import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import {
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import {
  WaBusinessNumberSource,
  WaBusinessNumberStatus,
} from '../enum/whatsapp.enum';
import {
  GupshupOwnAuthKind,
  WaProviderName,
} from '../type/whatsapp-provider.interface';

/**
 * One organisation's own WhatsApp Business number.
 *
 * Until this table the bot was a single platform number configured in env vars, answering anyone
 * whose organisation it could resolve. An organisation that wants its workers to message *its own*
 * number — its name in the chat header, its helplines in the crisis reply — connects it here, and
 * every message to that number is answered from that organisation's documents only.
 *
 * The env-configured number still works and is deliberately NOT a row here: it is the platform's,
 * belongs to no organisation, and a missing row must never take it down.
 *
 * Secrets are encrypted at rest (`WhatsAppCredentialCipherService`) and never returned by the API.
 * `appSecretEnc` is set only for a MANUAL number, whose webhooks Meta signs with the organisation's
 * own app secret; an Embedded Signup number lives on Ally's app and is signed with the env secret.
 */
@Entity('wa_business_numbers')
export class WaBusinessNumber extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /**
   * The organisation that connected the number, if any. Informational since chatbots: which bot
   * answers is decided by the connector, and Ally's own numbers belong to no organisation.
   */
  @Column({ type: 'uuid', name: 'tenant_id', nullable: true })
  tenantId?: string | null;

  /** The connector this number is the WhatsApp store of. */
  @Index('uq_wa_business_numbers_connector', ['connectorId'], {
    unique: true,
    where: '"deletedAt" IS NULL',
  })
  @Column({ type: 'uuid', name: 'connector_id', nullable: true })
  connectorId?: string | null;

  /**
   * Meta's id for the number, and the routing key on the shared webhook. Unique among live rows:
   * two organisations claiming one number would make every inbound message ambiguous.
   */
  @Index('uq_wa_business_numbers_phone_number_id', ['phoneNumberId'], {
    unique: true,
    where: '"deletedAt" IS NULL',
  })
  @Column({ type: 'varchar', length: 64, name: 'phone_number_id' })
  phoneNumberId!: string;

  @Column({ type: 'varchar', length: 64, name: 'waba_id' })
  wabaId!: string;

  @Column({
    type: 'varchar',
    length: 32,
    name: 'display_phone_number',
    nullable: true,
  })
  displayPhoneNumber?: string | null;

  @Column({ type: 'text', name: 'verified_name', nullable: true })
  verifiedName?: string | null;

  @Column({ type: 'text', name: 'access_token_enc' })
  accessTokenEnc!: string;

  @Column({ type: 'text', name: 'app_secret_enc', nullable: true })
  appSecretEnc?: string | null;

  /**
   * The unguessable path segment of this number's own webhook URL. A MANUAL number's Meta app is
   * the organisation's, configured by them, so it gets a URL of its own — that is what tells us
   * which app secret to check the signature with before anything in the body is trusted.
   */
  @Index('uq_wa_business_numbers_webhook_key', ['webhookKey'], {
    unique: true,
    where: '"deletedAt" IS NULL',
  })
  @Column({ type: 'varchar', length: 64, name: 'webhook_key' })
  webhookKey!: string;

  /**
   * WA-G: which provider the number is on. Every number before WA-G is 'meta'; a Gupshup number
   * sends through its Gupshup app (`gupshupAppId`) with its app token in `accessTokenEnc`. WA-G2:
   * 'gupshup_own' is a number on the organisation's own Gupshup account (`gupshupAuth`).
   */
  @Column({ type: 'varchar', length: 16, default: 'meta' })
  provider!: WaProviderName;

  @Column({
    type: 'varchar',
    length: 64,
    name: 'gupshup_app_id',
    nullable: true,
  })
  gupshupAppId?: string | null;

  /**
   * WA-G: the secret Gupshup sends back as a header on every callback to this number's URL
   * (Gupshup signs nothing). Encrypted like the access token; Gupshup numbers only.
   */
  @Column({ type: 'text', name: 'webhook_secret_enc', nullable: true })
  webhookSecretEnc?: string | null;

  /**
   * WA-G2: how Ally signs in to the organisation's own Gupshup account (`gupshup_own` only): its
   * static API key, or its Customer Secret, which mints 24-hour tokens. Either is in
   * `accessTokenEnc`, encrypted; a minted token is cached in `gupshupTokenEnc`.
   */
  @Column({ type: 'varchar', length: 16, name: 'gupshup_auth', nullable: true })
  gupshupAuth?: GupshupOwnAuthKind | null;

  /** WA-G2: when the Customer Secret expires, as the owner typed it from Gupshup. */
  @Column({
    type: 'timestamp',
    name: 'gupshup_secret_expires_at',
    nullable: true,
  })
  gupshupSecretExpiresAt?: Date | null;

  /** WA-G2: which expiry alert Ally admins were sent ('expiring', 'expired'), so each goes once. */
  @Column({
    type: 'varchar',
    length: 16,
    name: 'gupshup_secret_alert',
    nullable: true,
  })
  gupshupSecretAlert?: string | null;

  /** WA-G2: the token minted from the Customer Secret, encrypted, and when it stops working. */
  @Column({ type: 'text', name: 'gupshup_token_enc', nullable: true })
  gupshupTokenEnc?: string | null;

  @Column({
    type: 'timestamp',
    name: 'gupshup_token_expires_at',
    nullable: true,
  })
  gupshupTokenExpiresAt?: Date | null;

  /**
   * WA-G2: Ally's own webhook subscription on the Gupshup app (both Gupshup routes). A disconnect
   * removes this one only: the app may also feed the organisation's other systems.
   */
  @Column({
    type: 'varchar',
    length: 64,
    name: 'gupshup_subscription_id',
    nullable: true,
  })
  gupshupSubscriptionId?: string | null;

  /**
   * WA-G2 (`gupshup_own`): the first time Gupshup sent our secret header. From then on the header
   * is required; until then the URL's unguessable key is the secret.
   */
  @Column({ type: 'timestamp', name: 'webhook_header_seen_at', nullable: true })
  webhookHeaderSeenAt?: Date | null;

  /** Shown to the admin to paste into Meta, so it is stored readable rather than encrypted. */
  @Column({ type: 'varchar', length: 64, name: 'verify_token' })
  verifyToken!: string;

  @Column({ type: 'varchar', length: 24 })
  source!: WaBusinessNumberSource;

  @Column({ type: 'varchar', length: 24 })
  status!: WaBusinessNumberStatus;

  @Column({ type: 'timestamp', name: 'last_checked_at', nullable: true })
  lastCheckedAt?: Date | null;

  @Column({ type: 'text', name: 'last_error', nullable: true })
  lastError?: string | null;

  @Column({ name: 'created_by', type: 'int' })
  createdBy!: number;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;

  @DeleteDateColumn()
  deletedAt?: Date;
}
