import test from 'node:test';
import assert from 'node:assert/strict';
import { redact, redactData } from '../../src/modules/knowledge/public.js';

test('redact replaces each secret shape and leaves the surrounding text', () => {
  const samples = [
    '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEA\nAAAA\n-----END OPENSSH PRIVATE KEY-----',
    'sk-ant-api03-' + 'a'.repeat(30),
    'sk-proj-' + 'B'.repeat(24),
    'ghp_' + 'c'.repeat(36),
    'github_pat_' + 'D1_'.repeat(20),
    'xoxb-1234567890-abcdef',
    'AKIAABCDEFGHIJKLMNOP',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
    'mypi_' + 'e'.repeat(43),
  ];
  for (const secret of samples) assert.equal(redact(`before ${secret} after`), 'before [redacted] after');
  assert.equal(redact('Authorization: Bearer abcdefghijklmnop0123'), 'Authorization: Bearer [redacted]');
  assert.equal(redact('url?password=hunter2&next=1 TOKEN: abc "secret=x"'), 'url?password=[redacted]&next=1 TOKEN: [redacted] "secret=[redacted]"');
  assert.equal(redact('api_key=k1 apikey:k2 passwd=k3'), 'api_key=[redacted] apikey:[redacted] passwd=[redacted]');
  const plain = 'sk-ill a token in home/projects/yokeloop/mypi/tasks/MP-1-x/plan.md Bearer short';
  assert.equal(redact(plain), plain);
});

test('redactData walks nested objects and arrays', () => {
  const secret = 'ghp_' + 'z'.repeat(36);
  assert.deepEqual(redactData({ question: 'q', options: ['a', `use ${secret}`], nested: { n: 1, list: [[secret]] }, flag: true }),
    { question: 'q', options: ['a', 'use [redacted]'], nested: { n: 1, list: [['[redacted]']] }, flag: true });
});
