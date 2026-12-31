import { Injectable } from '@nestjs/common';
import { SESService } from 'src/aws/service/ses.service';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import type { StorypotRole } from '../storypot.constants';

const ROLE_LINE: Record<StorypotRole, string> = {
  owner:
    "You're the Owner. Sign in to add your ingredients and invite your team.",
  editor: "You're an Editor. Sign in to make and change videos.",
  approver: "You're an Approver. Sign in to check, approve and share videos.",
  viewer: "You're a Viewer. Sign in to watch your team's videos.",
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Storypot's invitation email. Sent through Ally's general email service. */
@Injectable()
export class StorypotMailService {
  private readonly logger = LoggerService.getInstance(StorypotMailService.name);

  constructor(
    private readonly ses: SESService,
    private readonly config: AppConfigService,
  ) {}

  storypotUrl(): string {
    return `${(this.config.adminBaseUrl || '').replace(/\/$/, '')}/storypot`;
  }

  /** True when the email was handed to the mail service. Never throws: the invitation is already saved. */
  async sendInvitation(input: {
    to: string;
    organisationName: string;
    role: StorypotRole;
  }): Promise<boolean> {
    const url = this.storypotUrl();
    const heading = `${input.organisationName} can now make videos with Storypot`;
    const line = ROLE_LINE[input.role];
    const html = `<!doctype html><html><body style="margin:0;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">
<div style="max-width:480px;margin:0 auto">
<p style="font-size:14px;margin:0 0 16px">Ally Storypot</p>
<h1 style="font-size:22px;line-height:1.3;margin:0 0 12px">${escapeHtml(heading)}</h1>
<p style="font-size:16px;line-height:1.5;margin:0 0 20px">${escapeHtml(line)}</p>
<p style="margin:0 0 20px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 20px;background:#264d8e;color:#ffffff;text-decoration:none;border-radius:6px;font-size:16px">Open Storypot</a></p>
<p style="font-size:14px;line-height:1.5;margin:0;color:#555555">Sign in with this email address. We'll send you a code. Storypot has its own sign-in page, and this invitation gives no access to anything else in Ally.</p>
</div></body></html>`;
    try {
      return await this.ses.sendEmail({
        from: this.config.email?.sourceEmail,
        to: input.to,
        subject: heading,
        body: html,
        isHtml: true,
        purpose: 'storypot invitation',
        alertOnFailure: false,
        maskRecipientsInLog: true,
      });
    } catch (error) {
      this.logger.warn('Storypot invitation email was not sent', error);
      return false;
    }
  }
}
