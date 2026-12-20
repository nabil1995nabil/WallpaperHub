"use strict";
const PUSH_ENDPOINT_HOSTS = [
    "fcm.googleapis.com",
    "updates.push.services.mozilla.com",
    "web.push.apple.com"
];
const PUSH_ENDPOINT_SUFFIXES = [
    ".push.services.mozilla.com",
    ".notify.windows.com",
    ".push.apple.com"
];
function validatePushSubscription(subscription){
    if(!subscription||typeof subscription!=="object")return null;
    const endpoint=String(subscription.endpoint||"").trim();
    const p256dh=String(subscription.keys?.p256dh||"").trim();
    const auth=String(subscription.keys?.auth||"").trim();
    if(endpoint.length>2048)return null;
    let url;
    try{url=new URL(endpoint);}catch(_error){return null;}
    if(url.protocol!=="https:"||url.username||url.password||(url.port&&url.port!=="443"))return null;
    const host=url.hostname.toLowerCase();
    const allowed=PUSH_ENDPOINT_HOSTS.includes(host)||
        PUSH_ENDPOINT_SUFFIXES.some(suffix=>host.endsWith(suffix));
    if(!allowed)return null;
    if(!/^[A-Za-z0-9_-]{80,120}$/.test(p256dh))return null;
    if(!/^[A-Za-z0-9_-]{16,64}$/.test(auth))return null;
    return {endpoint:url.toString(),expirationTime:null,keys:{p256dh,auth}};
}

module.exports={validatePushSubscription};
