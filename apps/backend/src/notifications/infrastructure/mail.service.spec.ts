import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { PinoLogger } from 'nestjs-pino';
import type { MailConfig } from '../../config/mail.configuration';
import { MailService, type OutboundMail } from './mail.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

const createTransportMock = createTransport as unknown as jest.Mock;

const baseConfig: MailConfig = {
  enabled: true,
  host: 'smtp.example.test',
  port: 587,
  secure: false,
  user: 'smtp-user',
  pass: 'smtp-pass',
  from: 'AI Observability <no-reply@example.test>',
  alertCooldownSeconds: 300,
  dashboardUrl: 'http://localhost:3000',
};

const outboundMail: OutboundMail = {
  to: 'owner@acme.test',
  subject: '[ERROR] Payments API — Payment gateway timeout',
  text: 'plain text body',
  html: '<p>html body</p>',
};

describe('MailService', () => {
  let mockLogger: {
    setContext: jest.Mock;
    info: jest.Mock;
    debug: jest.Mock;
    error: jest.Mock;
    warn: jest.Mock;
  };
  let sendMail: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    mockLogger = {
      setContext: jest.fn(),
      info: jest.fn(),
      debug: jest.fn(),
      error: jest.fn(),
      warn: jest.fn(),
    };
    sendMail = jest.fn().mockResolvedValue({ messageId: '<abc@example.test>' });
    createTransportMock.mockReturnValue({ sendMail });
  });

  function createService(overrides: Partial<MailConfig> = {}): MailService {
    const configService = {
      getOrThrow: jest.fn().mockReturnValue({ ...baseConfig, ...overrides }),
    };

    return new MailService(
      configService as unknown as ConfigService,
      mockLogger as unknown as PinoLogger,
    );
  }

  it('does not create a transport when notifications are disabled', async () => {
    const service = createService({ enabled: false });

    service.onModuleInit();

    expect(service.isEnabled()).toBe(false);
    expect(createTransportMock).not.toHaveBeenCalled();
    expect(mockLogger.info).toHaveBeenCalledWith(
      'Email notifications disabled (set MAIL_ENABLED=true to enable)',
    );

    await service.send(outboundMail);

    expect(sendMail).not.toHaveBeenCalled();
    expect(mockLogger.debug).toHaveBeenCalledWith(
      { to: outboundMail.to, subject: outboundMail.subject },
      'Email suppressed because notifications are disabled',
    );
  });

  it('creates an authenticated SMTP transport when enabled', () => {
    const service = createService();

    service.onModuleInit();

    expect(service.isEnabled()).toBe(true);
    expect(createTransportMock).toHaveBeenCalledWith({
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      auth: { user: 'smtp-user', pass: 'smtp-pass' },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.example.test',
        port: 587,
        authenticated: true,
      }),
      'Email transport initialised',
    );
  });

  it('omits authentication for unauthenticated local relays', () => {
    const service = createService({ user: '', pass: '' });

    service.onModuleInit();

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({ auth: undefined }),
    );
  });

  it('sends mail through the transport and logs the message id', async () => {
    const service = createService();
    service.onModuleInit();

    await service.send(outboundMail);

    expect(sendMail).toHaveBeenCalledWith({
      from: baseConfig.from,
      to: outboundMail.to,
      subject: outboundMail.subject,
      text: outboundMail.text,
      html: outboundMail.html,
    });
    expect(mockLogger.info).toHaveBeenCalledWith(
      {
        to: outboundMail.to,
        subject: outboundMail.subject,
        messageId: '<abc@example.test>',
      },
      'Alert email sent',
    );
  });

  it('rejects when mail is enabled but the transport was never initialised', async () => {
    const service = createService();

    await expect(service.send(outboundMail)).rejects.toThrow(
      'Email transport is not initialised',
    );
  });
});
