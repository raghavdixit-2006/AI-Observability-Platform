import type { ErrorDetectionSource } from '../../domain/error-detected.event';

export interface ErrorAlertTemplateInput {
  organizationName: string;
  projectName: string;
  service: string;
  level: string;
  message: string;
  classification: string;
  confidence: number;
  eventId?: string;
  detectedAt: string;
  source: ErrorDetectionSource;
  dashboardUrl: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const MAX_SUBJECT_MESSAGE_LENGTH = 80;
const MAX_BODY_MESSAGE_LENGTH = 2_000;

/**
 * Log messages are untrusted input. Everything interpolated into the HTML
 * body must be escaped so a log line cannot inject markup into the alert.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

function formatDetectedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d{3}Z$/, ' UTC');
}

function renderRow(label: string, value: string): string {
  return `<tr><td style="padding:4px 16px 4px 0;color:#71717a;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;color:#18181b;font-weight:600;word-break:break-word;">${escapeHtml(value)}</td></tr>`;
}

export function buildErrorAlertEmail(
  input: ErrorAlertTemplateInput,
): RenderedEmail {
  const message = truncate(input.message, MAX_BODY_MESSAGE_LENGTH);
  const summary = truncate(singleLine(message), MAX_SUBJECT_MESSAGE_LENGTH);
  const projectName = truncate(singleLine(input.projectName), 80);
  const confidence = `${(input.confidence * 100).toFixed(1)}%`;
  const detectedAt = formatDetectedAt(input.detectedAt);
  const sourceLabel =
    input.source === 'manual' ? 'Manual prediction' : 'Ingestion pipeline';
  const dashboardLink = `${input.dashboardUrl}/logs`;

  const subject = `[ERROR] ${projectName} — ${summary}`;

  const text = [
    'AI Observability Platform — ERROR detected',
    '',
    `Organization : ${input.organizationName}`,
    `Project      : ${input.projectName}`,
    `Service      : ${input.service}`,
    `Level        : ${input.level}`,
    `Confidence   : ${confidence}`,
    `Detected at  : ${detectedAt}`,
    ...(input.eventId ? [`Event ID     : ${input.eventId}`] : []),
    `Source       : ${sourceLabel}`,
    '',
    'Message',
    '-------',
    message,
    '',
    `Open the dashboard: ${dashboardLink}`,
    '',
    'You are receiving this email because you are the owner of this organization.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;background:#ffffff;border:1px solid #e4e4e7;">
            <tr>
              <td style="background:#18181b;padding:20px 24px;">
                <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#a1a1aa;">AI Observability Platform</div>
                <div style="font-size:20px;font-weight:700;color:#ffffff;margin-top:6px;">ERROR detected</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;">
                  A log message was classified as <strong>${escapeHtml(input.classification)}</strong> with
                  <strong>${escapeHtml(confidence)}</strong> confidence.
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;line-height:1.6;border-collapse:collapse;">
                  ${renderRow('Organization', input.organizationName)}
                  ${renderRow('Project', input.projectName)}
                  ${renderRow('Service', input.service)}
                  ${renderRow('Level', input.level)}
                  ${renderRow('Confidence', confidence)}
                  ${renderRow('Detected at', detectedAt)}
                  ${input.eventId ? renderRow('Event ID', input.eventId) : ''}
                  ${renderRow('Source', sourceLabel)}
                </table>
                <div style="margin-top:22px;padding:16px;background:#fafafa;border-left:4px solid #dc2626;">
                  <div style="font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#71717a;">Message</div>
                  <pre style="margin:8px 0 0;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;color:#18181b;">${escapeHtml(message)}</pre>
                </div>
                <p style="margin:24px 0 0;">
                  <a href="${escapeHtml(dashboardLink)}" style="display:inline-block;background:#dc2626;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 18px;">Open dashboard</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;border-top:1px solid #e4e4e7;font-size:11px;line-height:1.6;color:#71717a;">
                You are receiving this email because you are the owner of ${escapeHtml(input.organizationName)}.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}
