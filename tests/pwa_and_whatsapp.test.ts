import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  canDisconnectWhatsApp,
  detectPwaPlatform,
  evaluateWhatsAppCoexistenceEligibility,
  isWithinWhatsAppServiceWindow,
  sanitizeClickToChatAttemptLabel,
} from '../src/utils/domainRules.ts';
import { verifyMetaWebhookSignature } from '../server/utils/webhookSignature.ts';

test('PWA platform detection separates standalone, iOS Safari, iOS non-Safari, Android, and Desktop', () => {
  const standalone = detectPwaPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    true,
  );
  assert.equal(standalone.platform, 'standalone');
  assert.equal(standalone.requiresHomeScreenForPush, false);

  const iosSafari = detectPwaPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    false,
  );
  assert.equal(iosSafari.platform, 'ios_safari');
  assert.equal(iosSafari.isIOS, true);
  assert.equal(iosSafari.isSafari, true);
  assert.equal(iosSafari.requiresHomeScreenForPush, true);

  const iosChrome = detectPwaPlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1',
    false,
  );
  assert.equal(iosChrome.platform, 'ios_other');
  assert.equal(iosChrome.isIOS, true);
  assert.equal(iosChrome.isSafari, false);
  assert.equal(iosChrome.requiresHomeScreenForPush, true);

  const android = detectPwaPlatform(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
    false,
  );
  assert.equal(android.platform, 'android');
  assert.equal(android.isAndroid, true);
  assert.equal(android.requiresHomeScreenForPush, false);

  const desktop = detectPwaPlatform(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    false,
  );
  assert.equal(desktop.platform, 'desktop_chromium');
});

test('WhatsApp coexistence eligibility checks env vars, Iraq +964 prefix, and linked devices count', () => {
  const unconfigured = evaluateWhatsAppCoexistenceEligibility({
    metaAppIdSet: false,
    metaAppSecretSet: false,
    metaConfigIdSet: false,
    accessTokenSet: false,
    phoneNumberIdSet: false,
    businessPhoneIntl: '9647887771110',
  });
  assert.equal(unconfigured.eligible, false);
  assert.equal(unconfigured.mode, 'not_configured');
  assert.ok(unconfigured.blockersAr.length > 0);

  const standardOnly = evaluateWhatsAppCoexistenceEligibility({
    metaAppIdSet: false,
    metaAppSecretSet: false,
    metaConfigIdSet: false,
    accessTokenSet: true,
    phoneNumberIdSet: true,
    businessPhoneIntl: '9647887771110',
  });
  assert.equal(standardOnly.eligible, false);
  assert.equal(standardOnly.mode, 'cloud_api_standard');

  const blockedDevices = evaluateWhatsAppCoexistenceEligibility({
    metaAppIdSet: true,
    metaAppSecretSet: true,
    metaConfigIdSet: true,
    accessTokenSet: true,
    phoneNumberIdSet: true,
    businessPhoneIntl: '9647887771110',
    linkedDevicesCount: 5,
    existingBusinessPortfolioVerified: true,
    hasOfficialMetaApproval: true,
  });
  assert.equal(blockedDevices.eligible, false);
  assert.equal(blockedDevices.mode, 'coexistence_blocked');

  const ready = evaluateWhatsAppCoexistenceEligibility({
    metaAppIdSet: true,
    metaAppSecretSet: true,
    metaConfigIdSet: true,
    accessTokenSet: true,
    phoneNumberIdSet: true,
    businessPhoneIntl: '9647887771110',
    linkedDevicesCount: 2,
    existingBusinessPortfolioVerified: true,
    hasOfficialMetaApproval: true,
  });
  assert.equal(ready.eligible, true);
  assert.equal(ready.mode, 'coexistence_ready');
  assert.equal(ready.blockersAr.length, 0);
});

test('24-hour Meta Customer Service Window enforcement', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const twentyFiveHoursAgo = new Date(now.getTime() - 25 * 60 * 60 * 1000);

  const activeWindow = isWithinWhatsAppServiceWindow(oneHourAgo, now);
  assert.equal(activeWindow.withinWindow, true);
  assert.ok(activeWindow.remainingMinutes > 1300);

  const expiredWindow = isWithinWhatsAppServiceWindow(twentyFiveHoursAgo, now);
  assert.equal(expiredWindow.withinWindow, false);
  assert.equal(expiredWindow.remainingMinutes, 0);

  const emptyWindow = isWithinWhatsAppServiceWindow(null, now);
  assert.equal(emptyWindow.withinWindow, false);
});

test('WhatsApp channel disconnect is restricted exclusively to SUPER_ADMIN', () => {
  assert.equal(canDisconnectWhatsApp(['SUPER_ADMIN']), true);
  assert.equal(canDisconnectWhatsApp(['ADMIN']), false);
  assert.equal(canDisconnectWhatsApp(['MANAGER']), false);
  assert.equal(canDisconnectWhatsApp(['CUSTOMER']), false);
});

test('Click-to-Chat honest logging never allows SENT status', () => {
  assert.equal(sanitizeClickToChatAttemptLabel('click_to_chat'), 'click_to_chat');
  assert.equal(sanitizeClickToChatAttemptLabel('pending_manual'), 'pending_manual');
  assert.notEqual(sanitizeClickToChatAttemptLabel('SENT'), 'SENT');
  assert.equal(sanitizeClickToChatAttemptLabel('SENT'), 'click_to_chat');
});

test('Meta webhook HMAC-SHA256 signature verification validates authentic payloads and rejects tampering', () => {
  const secret = 'test_meta_app_secret_only';
  const body = JSON.stringify({ entry: [{ id: '123', changes: [] }] });
  const digest = crypto.createHmac('sha256', secret).update(body).digest('hex');

  assert.equal(verifyMetaWebhookSignature(body, `sha256=${digest}`, secret), true);
  assert.equal(verifyMetaWebhookSignature(`${body} `, `sha256=${digest}`, secret), false);
  assert.equal(verifyMetaWebhookSignature(body, 'sha256=deadbeef', secret), false);
  assert.equal(verifyMetaWebhookSignature(body, undefined, secret), false);
});
