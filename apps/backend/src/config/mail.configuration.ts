import { registerAs } from '@nestjs/config';

export const MAIL_CONFIG_NAMESPACE = 'mail';

export interface MailConfig {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  alertCooldownSeconds: number;
  dashboardUrl: string;
}

const DEFAULT_SMTP_PORT = 587;
const DEFAULT_ALERT_COOLDOWN_SECONDS = 300;
const DEFAULT_DASHBOARD_URL = 'http://localhost:3000';
const DEFAULT_FROM = 'AI Observability <no-reply@localhost>';

/**
 * Joi converts validated environment values to native booleans/numbers, so the
 * configuration factory must tolerate both native values and raw strings.
 */
function readBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return fallback;

  const normalised = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalised)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalised)) return false;
  return fallback;
}

function readNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export default registerAs(MAIL_CONFIG_NAMESPACE, (): MailConfig => {
  const cooldown = readNumber(
    process.env.MAIL_ALERT_COOLDOWN_SECONDS,
    DEFAULT_ALERT_COOLDOWN_SECONDS,
  );

  return {
    enabled: readBoolean(process.env.MAIL_ENABLED, false),
    host: process.env.SMTP_HOST?.trim() ?? '',
    port: readNumber(process.env.SMTP_PORT, DEFAULT_SMTP_PORT),
    secure: readBoolean(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER?.trim() ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.MAIL_FROM?.trim() || DEFAULT_FROM,
    // A zero cooldown is valid and disables throttling (useful for demos).
    alertCooldownSeconds: Math.max(0, cooldown),
    dashboardUrl: (
      process.env.DASHBOARD_URL?.trim() || DEFAULT_DASHBOARD_URL
    ).replace(/\/+$/, ''),
  };
});
