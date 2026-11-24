import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { PinoLogger } from 'nestjs-pino';
import {
  MAIL_CONFIG_NAMESPACE,
  type MailConfig,
} from '../../config/mail.configuration';

const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 20_000;

export interface OutboundMail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

@Injectable()
export class MailService implements OnModuleInit {
  private readonly config: MailConfig;
  private transporter: Transporter | null = null;

  constructor(
    configService: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.config = configService.getOrThrow<MailConfig>(MAIL_CONFIG_NAMESPACE);
    logger.setContext(MailService.name);
  }

  onModuleInit(): void {
    if (!this.config.enabled) {
      this.logger.info(
        'Email notifications disabled (set MAIL_ENABLED=true to enable)',
      );
      return;
    }

    this.transporter = createTransport({
      host: this.config.host,
      port: this.config.port,
      secure: this.config.secure,
      // Local relays (MailHog, Mailpit) often run without authentication.
      auth: this.config.user
        ? { user: this.config.user, pass: this.config.pass }
        : undefined,
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });

    this.logger.info(
      {
        host: this.config.host,
        port: this.config.port,
        secure: this.config.secure,
        authenticated: Boolean(this.config.user),
      },
      'Email transport initialised',
    );
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  async send(mail: OutboundMail): Promise<void> {
    if (!this.config.enabled) {
      this.logger.debug(
        { to: mail.to, subject: mail.subject },
        'Email suppressed because notifications are disabled',
      );
      return;
    }

    if (!this.transporter) {
      throw new Error('Email transport is not initialised');
    }

    const info = await this.transporter.sendMail({
      from: this.config.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });

    this.logger.info(
      { to: mail.to, subject: mail.subject, messageId: info.messageId },
      'Alert email sent',
    );
  }
}
