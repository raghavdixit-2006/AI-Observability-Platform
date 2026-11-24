import {
  buildErrorAlertEmail,
  escapeHtml,
  type ErrorAlertTemplateInput,
} from './error-alert.template';

const baseInput: ErrorAlertTemplateInput = {
  organizationName: 'Acme Corp',
  projectName: 'Payments API',
  service: 'payment-service',
  level: 'error',
  message: 'Payment gateway timeout after 30s',
  classification: 'ERROR',
  confidence: 0.923,
  eventId: 'evt-1',
  detectedAt: '2026-11-24T10:15:30.000Z',
  source: 'ingestion',
  dashboardUrl: 'http://localhost:3000',
};

describe('escapeHtml', () => {
  it('escapes every HTML-significant character', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('buildErrorAlertEmail', () => {
  it('renders the event details in the subject, text, and HTML bodies', () => {
    const email = buildErrorAlertEmail(baseInput);

    expect(email.subject).toBe(
      '[ERROR] Payments API — Payment gateway timeout after 30s',
    );

    expect(email.text).toContain('Organization : Acme Corp');
    expect(email.text).toContain('Project      : Payments API');
    expect(email.text).toContain('Service      : payment-service');
    expect(email.text).toContain('Level        : error');
    expect(email.text).toContain('Confidence   : 92.3%');
    expect(email.text).toContain('Detected at  : 2026-11-24 10:15:30 UTC');
    expect(email.text).toContain('Event ID     : evt-1');
    expect(email.text).toContain('Source       : Ingestion pipeline');
    expect(email.text).toContain('Payment gateway timeout after 30s');
    expect(email.text).toContain(
      'Open the dashboard: http://localhost:3000/logs',
    );

    expect(email.html).toContain('Acme Corp');
    expect(email.html).toContain('Payments API');
    expect(email.html).toContain('92.3%');
    expect(email.html).toContain('2026-11-24 10:15:30 UTC');
    expect(email.html).toContain('evt-1');
    expect(email.html).toContain('Ingestion pipeline');
    expect(email.html).toContain('href="http://localhost:3000/logs"');
  });

  it('escapes untrusted log content before interpolating it into HTML', () => {
    const email = buildErrorAlertEmail({
      ...baseInput,
      organizationName: '<Acme & Co>',
      projectName: 'A & B',
      message: `<script>alert("pwned") & 'quoted'</script>`,
    });

    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain(
      '&lt;script&gt;alert(&quot;pwned&quot;) &amp; &#39;quoted&#39;&lt;/script&gt;',
    );
    expect(email.html).toContain('&lt;Acme &amp; Co&gt;');
    expect(email.html).toContain('A &amp; B');
  });

  it('collapses newlines in the subject to prevent header injection', () => {
    const email = buildErrorAlertEmail({
      ...baseInput,
      message: 'first line\r\nBcc: attacker@example.com',
    });

    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.subject).toContain('first line Bcc: attacker@example.com');
  });

  it('truncates an oversized message in the subject and body', () => {
    const email = buildErrorAlertEmail({
      ...baseInput,
      message: 'a'.repeat(2_500),
    });

    expect(email.subject).toContain('…');
    expect(email.text).toContain(`${'a'.repeat(1_999)}…`);
    expect(email.text).not.toContain('a'.repeat(2_001));
    expect(email.html).toContain(`${'a'.repeat(1_999)}…`);
  });

  it('labels manual predictions and omits the event id when absent', () => {
    const email = buildErrorAlertEmail({
      ...baseInput,
      eventId: undefined,
      source: 'manual',
    });

    expect(email.text).toContain('Source       : Manual prediction');
    expect(email.text).not.toContain('Event ID');
    expect(email.html).toContain('Manual prediction');
    expect(email.html).not.toContain('Event ID');
  });

  it('passes an unparseable timestamp through unchanged', () => {
    const email = buildErrorAlertEmail({
      ...baseInput,
      detectedAt: 'not-a-timestamp',
    });

    expect(email.text).toContain('Detected at  : not-a-timestamp');
    expect(email.html).toContain('not-a-timestamp');
  });

  it('formats zero confidence without losing precision', () => {
    const email = buildErrorAlertEmail({ ...baseInput, confidence: 0 });

    expect(email.text).toContain('Confidence   : 0.0%');
  });
});
