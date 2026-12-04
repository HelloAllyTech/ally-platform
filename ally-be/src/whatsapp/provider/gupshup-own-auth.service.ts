import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { WhatsAppCredentialCipherService } from '../service/whatsapp-credential-cipher.service';
import { GupshupOwnAuthKind } from '../type/whatsapp-provider.interface';
import { GupshupError } from './gupshup-error';
import {
  GupshupOwnAppProfile,
  GupshupOwnAuth,
  GupshupSelfServeClient,
  isAuthRefused,
} from './gupshup-self-serve.client';

/**
 * What the owner's screen is told when Gupshup refuses (`T.errors` in TEXTS-WA-G2.md): never
 * Gupshup's own words.
 */
export type GupshupOwnCheckError =
  | 'gupshup_own_wrong_key'
  | 'gupshup_own_wrong_app'
  | 'gupshup_own_unreachable';

/** A Gupshup failure as the screen's error code. 400 and 404 mean the app id isn't on the account. */
export function gupshupOwnCheckError(error: unknown): GupshupOwnCheckError {
  if (isAuthRefused(error)) return 'gupshup_own_wrong_key';
  const status = (error as GupshupError)?.response?.status;
  if (status === 400 || status === 404) return 'gupshup_own_wrong_app';
  return 'gupshup_own_unreachable';
}

/** A token is replaced an hour before Gupshup's 24 hours are up. */
export const GUPSHUP_TOKEN_MARGIN_MS = 60 * 60 * 1000;

/**
 * Where an organisation's Gupshup credential lives: a number, or a setup still waiting for its
 * number. Both tables keep the key or secret encrypted (`credentialColumn`) and a minted token in
 * `gupshup_token_enc` / `gupshup_token_expires_at`.
 */
export interface GupshupOwnHolder {
  table: 'wa_business_numbers' | 'wa_number_setups';
  id: string;
  appId: string;
  kind: GupshupOwnAuthKind;
  credentialEnc: string;
  tokenEnc: string | null;
  tokenExpiresAt: Date | null;
}

const CREDENTIAL_COLUMN = {
  wa_business_numbers: 'access_token_enc',
  wa_number_setups: 'app_token_enc',
} as const;

/**
 * WA-G2: the credential a call to an organisation's own Gupshup account is signed with.
 *
 * An API key is used as it is. A Customer Secret mints a 24-hour token, stored encrypted on the
 * row and shared by every instance; it is replaced an hour before it ends. Gupshup allows three
 * live tokens per app, so the mint happens under a Postgres advisory lock on the row and re-reads
 * it first: two instances never mint at once, and a restart reuses the stored token.
 *
 * Never logs a key, secret or token.
 */
@Injectable()
export class GupshupOwnAuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cipher: WhatsAppCredentialCipherService,
    private readonly client: GupshupSelfServeClient,
  ) {}

  async authFor(
    holder: GupshupOwnHolder,
    now = new Date(),
  ): Promise<GupshupOwnAuth> {
    const credential = await this.cipher.decrypt(
      holder.credentialEnc,
      'Gupshup credential',
    );
    if (holder.kind === 'api_key')
      return { kind: 'api_key', value: credential };
    if (fresh(holder.tokenEnc, holder.tokenExpiresAt, now)) {
      return {
        kind: 'bearer',
        value: await this.cipher.decrypt(holder.tokenEnc!, 'Gupshup token'),
      };
    }
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `gupshup-token:${holder.table}:${holder.id}`,
      ]);
      const [row]: {
        gupshup_token_enc: string | null;
        gupshup_token_expires_at: Date | null;
      }[] = await manager.query(
        `SELECT gupshup_token_enc, gupshup_token_expires_at FROM ${holder.table} WHERE id = $1`,
        [holder.id],
      );
      if (
        row &&
        fresh(row.gupshup_token_enc, row.gupshup_token_expires_at, now)
      ) {
        return {
          kind: 'bearer' as const,
          value: await this.cipher.decrypt(
            row.gupshup_token_enc!,
            'Gupshup token',
          ),
        };
      }
      const { token, expiresAt } = await this.client.mintAppToken(
        holder.appId,
        credential,
      );
      await manager.query(
        `UPDATE ${holder.table}
            SET gupshup_token_enc = $2, gupshup_token_expires_at = $3
          WHERE id = $1`,
        [holder.id, await this.cipher.encrypt(token), expiresAt],
      );
      return { kind: 'bearer' as const, value: token };
    });
  }

  /**
   * "Check with Gupshup": the credential the owner typed, tried on the app. A Customer Secret
   * mints a token (proving secret and app id together; the caller stores it), an API key reads the
   * app's profile. Either way the app's number and names come back. A refusal is a 400 with the
   * screen's error code; the credential is never in it.
   */
  async verify(
    appId: string,
    kind: GupshupOwnAuthKind,
    value: string,
  ): Promise<{
    auth: GupshupOwnAuth;
    minted: { token: string; expiresAt: Date } | null;
    profile: GupshupOwnAppProfile;
  }> {
    try {
      const minted =
        kind === 'customer_secret'
          ? await this.client.mintAppToken(appId, value)
          : null;
      const auth: GupshupOwnAuth = minted
        ? { kind: 'bearer', value: minted.token }
        : { kind: 'api_key', value };
      const profile = await this.client.appProfile(appId, auth);
      return { auth, minted, profile };
    } catch (error) {
      throw new BadRequestException({ errorCode: gupshupOwnCheckError(error) });
    }
  }

  /** Gupshup refused the stored token: the next call mints a new one. */
  async forgetToken(
    holder: Pick<GupshupOwnHolder, 'table' | 'id'>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE ${holder.table}
          SET gupshup_token_enc = NULL, gupshup_token_expires_at = NULL
        WHERE id = $1`,
      [holder.id],
    );
  }

  /** The column a holder's key or secret is in (for the callers that write it). */
  static credentialColumn(table: GupshupOwnHolder['table']): string {
    return CREDENTIAL_COLUMN[table];
  }
}

function fresh(
  tokenEnc: string | null,
  expiresAt: Date | null,
  now: Date,
): boolean {
  return Boolean(
    tokenEnc &&
    expiresAt &&
    new Date(expiresAt).getTime() - now.getTime() > GUPSHUP_TOKEN_MARGIN_MS,
  );
}
