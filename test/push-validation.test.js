"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {validatePushSubscription} = require("../src/push-validation");

const keys = {p256dh:"A".repeat(87), auth:"B".repeat(22)};

test("accepts known push providers", () => {
    for (const endpoint of [
        "https://fcm.googleapis.com/fcm/send/abc",
        "https://updates.push.services.mozilla.com/wpush/v2/abc",
        "https://web.push.apple.com/abc",
        "https://db5p.notify.windows.com/?token=abc"
    ]) {
        assert.ok(validatePushSubscription({endpoint,keys}), endpoint);
    }
});

test("rejects SSRF and lookalike endpoints", () => {
    for (const endpoint of [
        "https://evil.example.com/abc",
        "http://fcm.googleapis.com/abc",
        "https://169.254.169.254/latest/meta-data",
        "https://fcm.googleapis.com.evil.com/abc",
        "https://user:pass@fcm.googleapis.com/abc",
        "https://fcm.googleapis.com:8443/abc"
    ]) {
        assert.equal(validatePushSubscription({endpoint,keys}), null, endpoint);
    }
});

test("rejects malformed keys", () => {
    assert.equal(validatePushSubscription({
        endpoint:"https://fcm.googleapis.com/abc",
        keys:{p256dh:"short",auth:keys.auth}
    }), null);
});
