const feed = document.getElementById('feed');
const form = document.getElementById('composer');
const input = document.getElementById('message');
const send = form.querySelector('.send');

let supabaseClient = null;
let currentUser = null;
let realtimeChannel = null;
let reconnectTimer = null;
let membersCache = [];
let communityOnlineIds=new Set();
let communityPresenceChannel=null;
const memberFollowState = new Map();
let memberFollowRefreshPromise = null;
let activeTab = 'general';
let activeCommunityTopic = null;
let privateTarget = null;
let privateConversationId = null;
let privateRealtimeChannel = null;
let privateVideoCallChannel = null;
let privateVideoCallReadyPromise = null;
let privateVideoCallChannelConversationId = null;
let privateVideoCallType = 'video';
let privateChatSettings = {
  showVoiceCall:true,showVideoCall:true,showAvatars:true,showTimes:true,
  compactMessages:false,confirmDelete:true,hideInboxPreview:false,background:'default'
};
let privateVideoCallConversationId = null;
let privateVideoCallPeer = null;
let privateVideoCallId = null;
let privateVideoCallState = "idle";
let privateVideoCallLocalStream = null;
let privateVideoCallPeerConnection = null;
let privateVideoCallPendingOffer = null;
let privateVideoCallTimeout = null;
let privateVideoCallDurationTimer = null;
let privateVideoCallStartedAt = 0;
let privateVideoCallMicMuted = false;
let privateVideoCallCameraOff = false;
let privateVideoCallFacingMode = "user";
let privateVideoCallChatOpen = false;
let privateConversationsCache = [];
let communityMessagesCache = [];
// إفراغ محلي خاص بالمستخدم الحالي فقط؛ لا يحذف رسائل Supabase ولا يؤثر على الآخرين.
function communityClearKey(){ return currentUser?.id ? `wh-community-clear:${currentUser.id}` : ''; }
function getCommunityClearAt(){ try{ const key=communityClearKey(); return key ? Number(localStorage.getItem(key)||0) : 0; }catch(_){ return 0; } }
function isVisibleAfterPersonalClear(message){ const at=getCommunityClearAt(); const created=Date.parse(message?.createdAt||''); return !at || !Number.isFinite(created) || created > at; }
let pendingImageData = null;
let pendingFileData = null;
let pendingPrivateImageData = null;
let pendingPrivateFileData = null;
let communityModeration = {
  communityBanned:false, chatFrozen:false, voiceFrozen:false,
  canRead:true, canWrite:true, canVoice:true,
  communityBanUntil:null, communityBanPermanent:false, communityBanReason:null,
  communityChatFreezeUntil:null, communityChatFreezePermanent:false, communityChatFreezeReason:null,
  communityVoiceFreezeUntil:null, communityVoiceFreezePermanent:false, communityVoiceFreezeReason:null,
  videoChatBanned:false, videoChatBanUntil:null, videoChatBanPermanent:false, videoChatBanReason:null
};
let communityModerationTimer = null;
let voiceModerationPollTimer = null;



// ================= Community message actions / replies =================
let activeReply = null;
let messageActionTarget = null;
let messageLongPressTimer = null;
let messageLongPressRow = null;
let messageLongPressStartX = 0;
let messageLongPressStartY = 0;
const MESSAGE_LONG_PRESS_MS = 520;

// ================= Real WebRTC Voice Room =================
const VOICE_MAX_PARTICIPANTS = 20;
let voiceChannel = null;
let voiceLocalStream = null;
let voicePeers = new Map();
let voiceIceQueues = new Map();
let voiceJoined = false;
let activeVoiceCallId = null;
let activeVoiceCallPeak = 1;
const pendingVoiceEndCallIds = new Set();
const postedVoiceEndCallIds = new Set();
let voiceMuted = false;
let voiceReadyPromise = null;
let voiceAudioContext = null;
let voiceAudioMonitors = new Map();
const voiceLocallyMutedParticipants=new Set();
const voiceBlockedParticipants=new Set();
const voiceBlockStatusChecked=new Set();
const voiceBlockStatusTasks=new Map();
let voiceParticipantMenuElement=null;
// مكالمة الفيديو: بيانات مؤقتة داخل Supabase Realtime فقط، دون تخزين الوسائط أو سجل دائم.
const VIDEO_MAX_PARTICIPANTS = 6;
let videoChannel = null;
let videoLocalStream = null;
let videoPeers = new Map();
let videoIceQueues = new Map();
let videoJoined = false;
let videoMicMuted = false;
let videoCameraOff = false;
let videoReadyPromise = null;
let videoModerationPollTimer = null;
let canManagePinnedMessage = false;
let pinnedMessagePermissionLoaded = false;
let pinnedMessageLoadPromise = null;
let currentPinnedMessage = null;
let pinnedMessageChannel = null;
let reactionsChannel = null;
const REACTION_EMOJIS = ['👍','❤️','😂','😮','😢','🔥'];


const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function initials(name){
  const value = String(name || 'عضو').trim();
  return value.slice(0, 1) || 'ع';
}

function timeOf(value){
  const date = new Date(value);
  if(Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ar-MA',{hour:'2-digit',minute:'2-digit'});
}

function safeAvatarUrl(value){
  const raw = String(value || '').trim();
  if(!raw) return '';
  try{
    const parsed = new URL(raw, window.location.origin);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : '';
  }catch(_error){ return ''; }
}
function escapeHtml(value){
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function avatarMarkup(user, className = 'message-avatar'){
  const name = user?.name || 'عضو';
  const avatar = safeAvatarUrl(user?.avatarUrl);
  const image = avatar
    ? `<img src="${escapeHtml(avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : escapeHtml(initials(name));
  return `<div class="${escapeHtml(className)}">${image}</div>`;
}

function updateComposerState(){
  const loggedIn = Boolean(currentUser);
  const canWrite = loggedIn && Boolean(communityModeration.canWrite);
  if(input){
    input.disabled = !canWrite;
    input.placeholder = !loggedIn
      ? 'سجّل الدخول للمشاركة في المجتمع'
      : (!communityModeration.canWrite
        ? (communityModeration.communityBanned
          ? 'تم استبعادك من المجتمع'
          : 'الكتابة مجمدة على حسابك مؤقتًا')
        : 'اكتب رسالة للمجتمع...');
  }
  if(send){
    send.disabled = !canWrite;
    send.setAttribute('aria-disabled', String(!canWrite));
  }
}

function showToast(text){
  const toast = $('#toast');
  if(!toast) return;
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function updateCommunityModerationNotice(){
  const notice=$('#communityModerationNotice');
  const title=$('#communityModerationTitle');
  const text=$('#communityModerationText');
  if(!notice || !title || !text) return;
  const clear=!currentUser || (
    communityModeration.canWrite &&
    communityModeration.canVoice &&
    communityModeration.canRead
  );
  if(clear){ notice.classList.add('hidden'); return; }
  notice.classList.remove('hidden');
  if(communityModeration.communityBanned){
    title.textContent='تم استبعادك من مجتمع WallpaperHub';
    text.textContent=communityModeration.communityBanPermanent
      ? 'تم تقييد وصولك إلى المجتمع بشكل دائم.'
      : `ينتهي الاستبعاد في ${timeOfDate(communityModeration.communityBanUntil)}.`;
    return;
  }
  const parts=[];
  if(communityModeration.chatFrozen)
    parts.push(`الكتابة مجمدة حتى ${timeOfDate(communityModeration.communityChatFreezeUntil)}`);
  if(communityModeration.voiceFrozen)
    parts.push(`الصوت مجمد حتى ${timeOfDate(communityModeration.communityVoiceFreezeUntil)}`);
  title.textContent='يوجد تقييد مؤقت على حسابك في المجتمع';
  text.textContent=parts.join(' · ') || 'بعض صلاحيات المجتمع موقوفة مؤقتًا.';
}

function timeOfDate(value){
  const d=new Date(value);
  if(!value || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-MA',{dateStyle:'medium',timeStyle:'short'});
}

function applyCommunityModerationState(state){
  if(!state) return;
  communityModeration={...communityModeration,...state};
  updateComposerState();
  updateCommunityModerationNotice();
  const joinVoice=$('#joinVoice');
  if(joinVoice){
    joinVoice.disabled=Boolean(!currentUser || !communityModeration.canVoice);
    joinVoice.title=communityModeration.canVoice ? '' : 'المحادثة الصوتية غير متاحة لحسابك حاليًا';
  }
}

async function loadCommunityModeration({silent=false}={}){
  if(!currentUser){
    applyCommunityModerationState({
      communityBanned:false,chatFrozen:false,voiceFrozen:false,
      canRead:true,canWrite:false,canVoice:false
    });
    return null;
  }
  try{
    const result=await fetchJson('/api/community/moderation/me',{headers:await authHeaders()});
    applyCommunityModerationState(result.moderation);
    return result.moderation;
  }catch(error){
    if(!silent) showToast(error.message||'تعذر التحقق من حالة المجتمع');
    return null;
  }
}

function ensureCommunityPermission(kind){
  if(!currentUser){ showToast('سجّل الدخول أولًا'); return false; }
  if(kind==='read' && !communityModeration.canRead){
    showToast('تم استبعادك من المجتمع حاليًا'); return false;
  }
  if(kind==='write' && !communityModeration.canWrite){
    showToast(communityModeration.communityBanned
      ? 'تم استبعادك من المجتمع ولا يمكنك الكتابة'
      : 'تم تجميد الكتابة في المجتمع مؤقتًا');
    return false;
  }
  if(kind==='voice' && !communityModeration.canVoice){
    if(communityModeration.communityBanned){
      showToast(communityModeration.communityBanPermanent
        ? 'تم استبعادك من المجتمع بشكل دائم.'
        : `تم استبعادك من المجتمع إلى تاريخ ${timeOfDate(communityModeration.communityBanUntil)}.`);
    }else{
      showToast(communityModeration.communityVoiceFreezePermanent
        ? 'تم حظرك من المحادثة الصوتية بشكل دائم.'
        : `تم حظرك من المحادثة الصوتية إلى تاريخ ${timeOfDate(communityModeration.communityVoiceFreezeUntil)}.`);
    }
    return false;
  }
  return true;
}

function showCallBanNotice(moderation, kind='video'){
  const isVideo = kind === 'video';
  const banned = isVideo ? moderation?.videoChatBanned : moderation?.voiceFrozen;
  if(!banned) return false;
  const permanent = isVideo ? moderation?.videoChatBanPermanent : moderation?.communityVoiceFreezePermanent;
  const until = isVideo ? moderation?.videoChatBanUntil : moderation?.communityVoiceFreezeUntil;
  const label = isVideo ? 'مكالمات الفيديو' : 'المحادثة الصوتية';
  const message = permanent
    ? `تم حظرك من ${label} من قبل الإدارة بشكل دائم.`
    : `تم حظرك من ${label} من قبل الإدارة إلى تاريخ ${timeOfDate(until)}.`;
  showToast(message);
  return true;
}

// تسجيل زيارة المجتمع في نظام النقاط المشترك.
// هذا يجعل الرسائل الجديدة تظهر كنقطة عند الأعضاء الآخرين، وتختفي عند دخولهم للمجتمع.
async function markCommunitySectionRead(){
  if(!currentUser || document.visibilityState !== 'visible') return;
  try{
    await fetchJson('/api/section-badges/community/read',{
      method:'PATCH',
      headers:await authHeaders()
    });
    if(typeof window.refreshWallpaperHubSectionBadges === 'function'){
      window.refreshWallpaperHubSectionBadges();
    }
  }catch(error){
    console.warn('COMMUNITY READ STATE ERROR:',error?.message || error);
  }
}

async function initSupabase(){
  const response = await fetch('/api/supabase/config',{cache:'no-store'});
  if(!response.ok) throw new Error('Supabase غير مهيأ');

  const config = await response.json();
  const {createClient} = window.supabase;

  supabaseClient = createClient(config.url, config.anonKey);

  const {data} = await supabaseClient.auth.getSession();
  currentUser = data?.session?.user || null;

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    updateProfileCard();
    updateComposerState();
    loadCommunityModeration({silent:true}).catch(()=>{});
    loadMembers().then(updateProfileCard).catch(()=>{});
    if(currentUser) loadPrivateConversations().then(()=>openPrivateConversationFromUrl()).catch(()=>{});
    if(currentUser && !window.__whUnreadPoll){
      window.__whUnreadPoll = setInterval(() => {
        if(document.visibilityState === 'visible') loadPrivateConversations().catch(()=>{});
      },25000);
    }
    if(currentUser) processCommunityRoomInviteFromUrl().catch(()=>{});
    else { clearRoomMessagesRealtime(); activeCommunityRoom=null; activeCommunityRoomRole='member'; }
  });

  await loadCommunityModeration({silent:true});
  await markCommunitySectionRead();
  subscribeToMessages();
  if(currentUser){
    await loadPrivateConversations();
    await openPrivateConversationFromUrl();
  }
}

async function authHeaders(){
  if(!supabaseClient) return {};
  const {data} = await supabaseClient.auth.getSession();
  const token = data?.session?.access_token;
  return token ? {Authorization:`Bearer ${token}`} : {};
}

async function fetchJson(url, options = {}){
  const response = await fetch(url,{
    cache:'no-store',
    ...options
  });

  const raw = await response.text();
  let result = {};
  try{
    result = raw ? JSON.parse(raw) : {};
  }catch(_error){
    result = {};
  }

  if(!response.ok || result.success === false){
    throw new Error(result.message || `تعذر تنفيذ الطلب (${response.status})`);
  }

  return result;
}


function messagePreviewText(message){
  if(!message) return 'رسالة';
  if(message.deleted) return 'تم حذف هذه الرسالة';
  const text = String(message.text || '').trim();
  if(text) return text;
  if(message.imageUrl) return '📷 صورة';
  if(message.fileUrl) return `📎 ${message.fileName || 'ملف'}`;
  return 'رسالة';
}


function openReportModal(message){
  const modal = $('#messageReportModal');
  if(!modal || !message?.id) return;

  const avatar = $('#messageReportAvatar');
  const name = $('#messageReportUser');
  const time = $('#messageReportTime');
  const preview = $('#messageReportPreview');
  const image = $('#messageReportImage');
  const file = $('#messageReportFile');
  const details = $('#messageReportDetails');
  const reason = $('#messageReportReason');
  const submit = $('#messageReportSubmit');
  const user = message.user || {};

  if(avatar){
    avatar.innerHTML = '';
    const avatarUrl = String(user.avatarUrl || '').trim();
    if(avatarUrl){
      const img = document.createElement('img');
      img.src = avatarUrl;
      img.alt = '';
      avatar.appendChild(img);
    }else{
      avatar.textContent = initials(user.name);
    }
  }

  if(name) name.textContent = user.name || 'عضو';
  if(time) time.textContent = timeOf(message.createdAt);
  if(preview) preview.textContent = messagePreviewText(message);

  if(image){
    image.classList.toggle('hidden', !message.imageUrl || Boolean(message.deleted));
    if(message.imageUrl && !message.deleted) image.src = message.imageUrl;
    else image.removeAttribute('src');
  }

  if(file){
    file.classList.toggle('hidden', !message.fileUrl || Boolean(message.deleted));
    file.textContent = message.fileName ? `📎 ${message.fileName}` : '📎 ملف مرفق';
    if(message.fileUrl && !message.deleted){
      file.href = message.fileUrl;
      file.download = message.fileName || '';
    }else{
      file.removeAttribute('href');
    }
  }

  if(reason) reason.value = '';
  if(details) details.value = '';
  if(submit){
    submit.disabled = false;
    submit.dataset.messageId = String(message.id);
  }

  modal.classList.remove('hidden');
  requestAnimationFrame(() => {
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden','false');
  });
}

function closeReportModal(){
  const modal = $('#messageReportModal');
  if(!modal) return;

  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden','true');

  clearTimeout(closeReportModal.timer);
  closeReportModal.timer = setTimeout(() => {
    if(!modal.classList.contains('is-open')) modal.classList.add('hidden');
  },220);
}

async function submitMessageReport(){
  const modal = $('#messageReportModal');
  const submit = $('#messageReportSubmit');
  const reason = $('#messageReportReason');
  const details = $('#messageReportDetails');

  if(!modal || !submit || !currentUser) return;

  const messageId = String(submit.dataset.messageId || '').trim();
  const selectedReason = String(reason?.value || '').trim();
  const explanation = String(details?.value || '').trim();

  if(!messageId){
    showToast('الرسالة غير صالحة');
    return;
  }

  if(!selectedReason){
    showToast('اختر سبب البلاغ أولًا');
    reason?.focus();
    return;
  }

  submit.disabled = true;

  try{
    const result = await fetchJson('/api/community/message-reports',{
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        ...(await authHeaders())
      },
      body:JSON.stringify({
        messageId,
        reason:selectedReason,
        details:explanation
      })
    });

    closeReportModal();
    showToast(result?.duplicate
      ? 'سبق أن أبلغت عن هذه الرسالة'
      : 'تم إرسال البلاغ إلى فريق الإدارة');
  }catch(error){
    showToast(error.message || 'تعذر إرسال البلاغ');
  }finally{
    submit.disabled = false;
  }
}

function closeMessageActionSheet(){
  const sheet = $('#messageActionSheet');
  if(!sheet) return;

  sheet.classList.remove('is-open');
  sheet.setAttribute('aria-hidden','true');

  clearTimeout(closeMessageActionSheet.timer);
  closeMessageActionSheet.timer = setTimeout(() => {
    if(!sheet.classList.contains('is-open')) sheet.classList.add('hidden');
  }, 220);

  messageActionTarget = null;
}

function openMessageActionSheet(message){
  if(!message?.id) return;

  const sheet = $('#messageActionSheet');
  const title = $('#messageActionTitle');
  const preview = $('#messageActionPreview');
  const avatar = $('#messageActionAvatar');
  const deleteButton = $('#messageActionDelete');
  const reportButton = $('#messageActionReport');

  if(!sheet || !title || !preview || !avatar) return;

  messageActionTarget = message;

  const user = message.user || {};
  title.textContent = user.name || 'عضو';
  preview.textContent = messagePreviewText(message);

  const avatarUrl = String(user.avatarUrl || '').trim();
  avatar.innerHTML = '';
  if(avatarUrl){
    const image = document.createElement('img');
    image.src = avatarUrl;
    image.alt = '';
    avatar.appendChild(image);
  }else{
    avatar.textContent = initials(user.name);
  }

  const mine = Boolean(currentUser && String(message.userId) === String(currentUser.id));

  if(deleteButton){
    deleteButton.classList.toggle('hidden', !mine || Boolean(message.deleted));
  }
  if(reportButton){
    reportButton.classList.toggle('hidden', mine || Boolean(message.deleted));
  }
  const pinButton=$('#messageActionPin');
  if(pinButton){
    // لا نخفي الزر أثناء مزامنة الصلاحية؛ لكن الخادم يبقى صاحب القرار النهائي.
    pinButton.classList.toggle('hidden', Boolean(message.deleted) || (pinnedMessagePermissionLoaded && !canManagePinnedMessage));
    pinButton.disabled = Boolean(message.deleted);
    const label=$('#messageActionPinLabel');
    if(label) label.textContent = !pinnedMessagePermissionLoaded
      ? 'جارٍ التحقق من الصلاحية...'
      : (canManagePinnedMessage
        ? (String(currentPinnedMessage?.id||'')===String(message.id)?'إلغاء تثبيت الرسالة للجميع':'تثبيت الرسالة للجميع')
        : 'تثبيت الرسالة (للمالك فقط)');
  }
  if(!pinnedMessagePermissionLoaded) loadPinnedMessage().then(()=>{
    if(messageActionTarget && String(messageActionTarget.id)===String(message.id)) openMessageActionSheet(messageActionTarget);
  }).catch(()=>{});

  clearTimeout(closeMessageActionSheet.timer);
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => {
    sheet.classList.add('is-open');
    sheet.setAttribute('aria-hidden','false');
  });
}

function setReplyTarget(message){
  if(!message?.id) return;

  activeReply = message;

  const composer = $('#replyComposer');
  const name = $('#replyComposerName');
  const preview = $('#replyComposerPreview');

  if(composer){
    composer.classList.remove('hidden');
    composer.setAttribute('aria-hidden','false');
  }
  if(name) name.textContent = message.user?.name || 'عضو';
  if(preview) preview.textContent = messagePreviewText(message);

  closeMessageActionSheet();
  input.focus();
}

function clearReplyTarget(){
  activeReply = null;
  const composer = $('#replyComposer');
  if(composer){
    composer.classList.add('hidden');
    composer.setAttribute('aria-hidden','true');
  }
}

function scrollToMessage(id){
  if(!id) return;

  const row = feed.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
  if(!row){
    showToast('الرسالة الأصلية غير موجودة');
    return;
  }

  row.scrollIntoView({behavior:'smooth',block:'center'});
  row.classList.remove('reply-highlight');

  requestAnimationFrame(() => row.classList.add('reply-highlight'));

  clearTimeout(row.replyHighlightTimer);
  row.replyHighlightTimer = setTimeout(() => row.classList.remove('reply-highlight'),1800);
}

function bindMessageLongPress(row, message){
  let moved = false;

  const cancel = () => {
    clearTimeout(messageLongPressTimer);
    messageLongPressTimer = null;
    messageLongPressRow = null;
  };

  row.addEventListener('pointerdown',event => {
    if(event.button !== undefined && event.button !== 0) return;

    messageLongPressRow = row;
    messageLongPressStartX = event.clientX;
    messageLongPressStartY = event.clientY;
    moved = false;

    clearTimeout(messageLongPressTimer);
    messageLongPressTimer = setTimeout(() => {
      if(!moved && messageLongPressRow === row) openMessageActionSheet(message);
      messageLongPressTimer = null;
    },MESSAGE_LONG_PRESS_MS);
  },{passive:true});

  row.addEventListener('pointermove',event => {
    if(messageLongPressRow !== row) return;

    const dx = Math.abs(event.clientX - messageLongPressStartX);
    const dy = Math.abs(event.clientY - messageLongPressStartY);

    if(dx > 10 || dy > 10){
      moved = true;
      cancel();
    }
  },{passive:true});

  row.addEventListener('pointerup',cancel,{passive:true});
  row.addEventListener('pointercancel',cancel,{passive:true});
  row.addEventListener('pointerleave',event => {
    if(event.pointerType === 'mouse') cancel();
  },{passive:true});

  row.addEventListener('contextmenu',event => {
    event.preventDefault();
    cancel();
    openMessageActionSheet(message);
  });
}


function safeMessageTextWithMentions(text){
  const fragment=document.createDocumentFragment(), value=String(text||'');
  const pattern=/@([\p{L}\p{N}_.-]+)/gu; let last=0,match;
  while((match=pattern.exec(value))){
    if(match.index>last) fragment.appendChild(document.createTextNode(value.slice(last,match.index)));
    const span=document.createElement('span'); span.className='message-mention'; span.textContent='@'+match[1]; fragment.appendChild(span);
    last=pattern.lastIndex;
  }
  if(last<value.length) fragment.appendChild(document.createTextNode(value.slice(last)));
  return fragment;
}
function renderMessageReactions(message,container){
  const reactions=Array.isArray(message?.reactions)?message.reactions:[];
  if(!container || !reactions.length) return;
  const summary=document.createElement('div'); summary.className='message-reaction-summary';
  reactions.forEach(item=>{
    const chip=document.createElement('button'); chip.type='button';
    chip.className='message-reaction-chip'+(item.reacted?' mine':'');
    chip.title=item.reacted?'تفاعلك — اضغط لإزالته أو تغييره':'اضغط للتفاعل بهذا الرمز';
    const emoji=document.createElement('span'); emoji.textContent=item.emoji;
    const count=document.createElement('span'); count.className='reaction-count'; count.textContent=String(item.count||1);
    chip.append(emoji,count); chip.addEventListener('click',()=>submitMessageReaction(message.id,item.emoji)); summary.appendChild(chip);
  });
  container.appendChild(summary);
}
function closeAllReactionPickers(except){
  $$('.message-reaction-picker',feed).forEach(p=>{if(p!==except)p.classList.add('hidden')});
  $$('.message-reaction-trigger',feed).forEach(b=>{if(b.parentElement?.querySelector('.message-reaction-picker')!==except)b.classList.remove('is-active')});
}
async function submitMessageReaction(messageId,emoji){
  if(!currentUser){showToast('سجّل الدخول للتفاعل مع الرسائل');return}
  try{
    const result=await fetchJson(`/api/community/messages/${encodeURIComponent(messageId)}/reactions`,{
      method:'POST',headers:{'Content-Type':'application/json',...(await authHeaders())},body:JSON.stringify({emoji})
    });
    const message=communityMessagesCache.find(m=>String(m.id)===String(messageId));
    if(message) message.reactions=result.reactions||[];
    const row=feed.querySelector(`[data-id="${CSS.escape(String(messageId))}"]`);
    if(row){
      row.querySelector('.message-reaction-summary')?.remove();
      renderMessageReactions(message||{reactions:result.reactions},row.querySelector('.message-stack'));
      row.querySelector('.message-reaction-picker')?.classList.add('hidden');
      row.querySelector('.message-reaction-trigger')?.classList.remove('is-active');
    }
  }catch(error){showToast(error.message||'تعذر حفظ التفاعل')}
}
async function refreshMessageReactions(messageId){
  try{
    const result=await fetchJson(`/api/community/messages/${encodeURIComponent(messageId)}/reactions`,{headers:await authHeaders()});
    const message=communityMessagesCache.find(m=>String(m.id)===String(messageId));
    if(message) message.reactions=result.reactions||[];
    const row=feed.querySelector(`[data-id="${CSS.escape(String(messageId))}"]`);
    if(row){row.querySelector('.message-reaction-summary')?.remove();renderMessageReactions(message||{reactions:result.reactions},row.querySelector('.message-stack'))}
  }catch(_error){}
}
function setupMessageReactionUI(message,stack,meta){
  const trigger=document.createElement('button'); trigger.type='button'; trigger.className='message-reaction-trigger';
  trigger.setAttribute('aria-label','تفاعل مع الرسالة');
  trigger.innerHTML='<span class="material-icons-round" aria-hidden="true">add_reaction</span>';
  const picker=document.createElement('div'); picker.className='message-reaction-picker hidden'; picker.setAttribute('role','group'); picker.setAttribute('aria-label','اختر تفاعلًا');
  REACTION_EMOJIS.forEach(emoji=>{
    const button=document.createElement('button'); button.type='button'; button.textContent=emoji; button.setAttribute('aria-label','تفاعل '+emoji);
    button.addEventListener('click',event=>{event.stopPropagation();submitMessageReaction(message.id,emoji);picker.classList.add('hidden');trigger.classList.remove('is-active')});
    picker.appendChild(button);
  });
  trigger.addEventListener('click',event=>{
    event.stopPropagation();const open=picker.classList.contains('hidden');closeAllReactionPickers(picker);
    picker.classList.toggle('hidden',!open);trigger.classList.toggle('is-active',open);
  });
  meta.appendChild(trigger);stack.appendChild(picker);renderMessageReactions(message,stack);
}
function renderPinnedMessageBanner(message){
  const banner=$('#pinnedMessageBanner'), text=$('#pinnedMessageText'); if(!banner||!text)return;
  currentPinnedMessage=message||null;
  if(!message?.id){banner.classList.add('hidden');return}
  text.textContent=`${message.user?.name||'عضو'}: ${messagePreviewText(message)}`;banner.classList.remove('hidden');
}
async function loadPinnedMessage(){
  if(pinnedMessageLoadPromise) return pinnedMessageLoadPromise;
  pinnedMessageLoadPromise=(async()=>{
    try{
      const result=await fetchJson('/api/community/pinned-message',{headers:await authHeaders()});
      canManagePinnedMessage=Boolean(result.canManage);
      renderPinnedMessageBanner(result.pinnedMessage||null);
    }catch(_error){
      canManagePinnedMessage=false;
    }finally{
      pinnedMessagePermissionLoaded=true;
      const pinButton=$('#messageActionPin');
      const target=messageActionTarget;
      if(pinButton){
        pinButton.disabled=false;
        pinButton.classList.toggle('hidden',!canManagePinnedMessage||Boolean(target?.deleted));
        const label=$('#messageActionPinLabel');
        if(label && target) label.textContent=String(currentPinnedMessage?.id||'')===String(target.id)
          ? 'إلغاء تثبيت الرسالة للجميع' : 'تثبيت الرسالة للجميع';
      }
    }
  })();
  try { await pinnedMessageLoadPromise; }
  finally { pinnedMessageLoadPromise=null; }
}
async function togglePinnedMessage(message){
  if(!message?.id)return;
  if(!pinnedMessagePermissionLoaded) await loadPinnedMessage();
  if(!canManagePinnedMessage){showToast('لا تملك صلاحية تثبيت الرسائل، أو تعذر التحقق من الصلاحية');return;}
  const pinned=String(currentPinnedMessage?.id||'')===String(message.id);
  try{
    if(pinned){await fetchJson('/api/community/pinned-message',{method:'DELETE',headers:await authHeaders()});renderPinnedMessageBanner(null);showToast('تم إلغاء تثبيت الرسالة للجميع')}
    else{const result=await fetchJson('/api/community/pinned-message',{method:'POST',headers:{'Content-Type':'application/json',...(await authHeaders())},body:JSON.stringify({messageId:String(message.id)})});renderPinnedMessageBanner(result.pinnedMessage||message);showToast('تم تثبيت الرسالة للجميع')}
    closeMessageActionSheet();
  }catch(error){showToast(error.message||'تعذر تغيير الرسالة المثبتة')}
}
function scrollToPinnedMessage(){
  if(!currentPinnedMessage?.id){showToast('لا توجد رسالة مثبتة حاليًا');return}
  if(!hasMessage(currentPinnedMessage.id)){loadMessages().then(()=>scrollToMessage(currentPinnedMessage.id)).catch(()=>showToast('تعذر تحميل الرسالة المثبتة'));return}
  scrollToMessage(currentPinnedMessage.id);
}
function updateMentionSuggestions(){
  const box=$('#mentionSuggestions');if(!box)return;
  const cursor=input.selectionStart??input.value.length, before=input.value.slice(0,cursor);
  const match=/(?:^|\s)@([\p{L}\p{N}_.-]{0,32})$/u.exec(before);
  if(!match||!currentUser){box.classList.add('hidden');box.innerHTML='';return}
  const query=String(match[1]||'').toLowerCase();
  const list=membersCache.filter(m=>String(m.id)!==String(currentUser.id)).filter(m=>{
    return !query||String(m.username||'').toLowerCase().includes(query)||String(m.name||'').toLowerCase().includes(query)
  }).slice(0,7);
  box.innerHTML='';
  if(!list.length){const empty=document.createElement('div');empty.className='mention-option-copy';empty.style.padding='10px';empty.textContent='لا يوجد أعضاء مطابقون';box.appendChild(empty);box.classList.remove('hidden');return}
  list.forEach(member=>{
    const option=document.createElement('button');option.type='button';option.className='mention-option';option.setAttribute('role','option');
    const avatar=document.createElement('span');avatar.className='mention-option-avatar';
    if(member.avatarUrl){const img=document.createElement('img');img.src=member.avatarUrl;img.alt='';avatar.appendChild(img)}else avatar.textContent=initials(member.name);
    const copy=document.createElement('span');copy.className='mention-option-copy';const name=document.createElement('b');name.textContent=member.name||'عضو';
    const username=document.createElement('small');username.textContent=member.username?'@'+member.username:'عضو في المجتمع';copy.append(name,username);option.append(avatar,copy);
    option.addEventListener('mousedown',e=>e.preventDefault());
    option.addEventListener('click',()=>{
      const pos=input.selectionStart??input.value.length, prefix=input.value.slice(0,pos), token=/(?:^|\s)@([\p{L}\p{N}_.-]{0,32})$/u.exec(prefix);if(!token)return;
      const start=pos-token[0].length+(token[0].startsWith(' ')?1:0), label=String(member.username||member.name||'').replace(/^@/,'').trim().replace(/\s+/g,'_'), insertion='@'+label+' ';
      input.value=input.value.slice(0,start)+insertion+input.value.slice(pos);input.setSelectionRange(start+insertion.length,start+insertion.length);input.focus();box.classList.add('hidden');box.innerHTML='';
    });
    box.appendChild(option);
  });
  box.classList.remove('hidden');
}

const VOICE_EVENT_PREFIX = '[[WH_VOICE_CALL_EVENT]]';

function parseVoiceCallEvent(message){
  const text = String(message?.text || message?.content || '');
  if(!text.startsWith(VOICE_EVENT_PREFIX)) return null;
  try{
    const event = JSON.parse(text.slice(VOICE_EVENT_PREFIX.length));
    return event && ['start','end'].includes(event.type) && event.callId ? event : null;
  }catch(_error){ return null; }
}

function voiceCallState(callId){
  const events = communityMessagesCache
    .map(message => ({message,event:parseVoiceCallEvent(message)}))
    .filter(item => item.event && String(item.event.callId) === String(callId));
  const start = events.find(item => item.event.type === 'start');
  const end = events.filter(item => item.event.type === 'end').at(-1);
  return {start:start?.event || null, ended:Boolean(end), end:end?.event || null};
}

function latestActiveVoiceCall(){
  for(let i=communityMessagesCache.length-1;i>=0;i--){
    const event = parseVoiceCallEvent(communityMessagesCache[i]);
    if(event?.type !== 'start') continue;
    if(!voiceCallState(event.callId).ended) return event;
  }
  return null;
}

async function postVoiceCallEvent(type,callId,participants){
  if(!currentUser || !callId) return;
  const normalizedCallId=String(callId);
  if(type==='end'){
    if(postedVoiceEndCallIds.has(normalizedCallId)||pendingVoiceEndCallIds.has(normalizedCallId))return;
    pendingVoiceEndCallIds.add(normalizedCallId);
  }
  const profile = currentVoiceProfile();
  const content = VOICE_EVENT_PREFIX + JSON.stringify({
    type, callId:normalizedCallId, hostId:String(currentUser.id), hostName:profile.name,
    participants:Math.max(1,Number(participants)||1), endedAt:type === 'end' ? new Date().toISOString() : null
  });
  try{
    const result = await fetchJson('/api/community/messages',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(await authHeaders())},
      body:JSON.stringify({content})
    });
    if(result?.message) addRealtimeMessage(result.message);
    if(type==='end')postedVoiceEndCallIds.add(normalizedCallId);
    return result;
  }finally{
    if(type==='end')pendingVoiceEndCallIds.delete(normalizedCallId);
  }
}

function renderVoiceCallMessage(message,event){
  const row = document.createElement('article');
  row.className = 'message-row voice-call-message' + (currentUser && String(message.userId) === String(currentUser.id) ? ' mine' : '');
  row.dataset.id = String(message.id);
  const user = message.user || {};
  row.innerHTML = avatarMarkup(user);
  const stack = document.createElement('div');
  stack.className = 'message-stack';
  const card = document.createElement('div');
  card.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:nowrap;padding:8px 10px;border:1px solid #e6eaf2;border-radius:14px;background:#fbfcff;max-width:min(330px,100%);width:fit-content;box-sizing:border-box;box-shadow:0 2px 7px rgba(36,55,95,.035);';
  const icon = document.createElement('span');
  icon.textContent = '🎙️';
  icon.style.cssText = 'font-size:17px;line-height:1;flex:0 0 auto;';
  const copy = document.createElement('div');
  copy.style.cssText = 'flex:1;min-width:0;overflow:hidden;';
  const title = document.createElement('div');
  title.style.cssText = 'font-size:12px;line-height:1.45;font-weight:700;color:#202b43;overflow-wrap:anywhere;';
  const state = voiceCallState(event.callId);
  const liveCount = !state.ended && voiceChannel ? voicePresenceProfiles().length : 0;
  const count = Math.min(VOICE_MAX_PARTICIPANTS,Math.max(1,liveCount || Number(event.participants)||1));
  title.textContent = state.ended
    ? `انتهت المحادثة الصوتية · شارك فيها ${Math.max(count,Number(state.end?.participants)||count)} ${'أشخاص'}`
    : `${event.hostName || user.name || 'أحد الأعضاء'} بدأ محادثة صوتية`;
  const subtitle = document.createElement('div');
  subtitle.style.cssText = 'margin-top:2px;font-size:10px;line-height:1.4;color:#68758c;';
  if(state.ended){
    subtitle.textContent = `انتهت المحادثة · ${new Date(state.end?.endedAt || message.createdAt || Date.now()).toLocaleTimeString('ar-MA',{hour:'2-digit',minute:'2-digit'})}`;
  }else{
    subtitle.innerHTML = '<span style="color:#15966a;font-weight:700">● يجري محادثة صوتية</span>';
    subtitle.style.color = '#15966a';
  }
  copy.append(title,subtitle);
  card.append(icon,copy);
  if(!state.ended){
    const join = document.createElement('button');
    join.type = 'button';
    join.textContent = '＋ انضم';
    join.style.cssText = 'flex:0 0 auto;border:0;border-radius:9px;padding:6px 9px;background:#3156d8;color:#fff;font-size:11px;font-weight:700;white-space:nowrap;cursor:pointer;';
    join.disabled = !currentUser;
    join.title = currentUser ? 'الانضمام إلى المحادثة الصوتية' : 'سجّل الدخول أولاً';
    join.addEventListener('click',async()=>{
      try{
        const latest = latestActiveVoiceCall();
        if(!latest || String(latest.callId)!==String(event.callId)){
          showToast('انتهت هذه المحادثة الصوتية');
          return;
        }
        await showVoiceHero();
        await joinRealVoiceRoom();
      }catch(error){showToast(error?.message || 'تعذر الانضمام للمحادثة');}
    });
    card.appendChild(join);
  }
  stack.appendChild(card);
  row.appendChild(stack);
  return row;
}

function refreshVoiceCallMessages(){
  communityMessagesCache.forEach(message=>{
    const event=parseVoiceCallEvent(message);
    if(!event) return;
    const existing=feed.querySelector(`[data-id="${CSS.escape(String(message.id))}"]`);
    if(existing) existing.replaceWith(renderVoiceCallMessage(message,event));
  });
}

function appendMessageTextWithFileCards(container,text){
  const value=String(text||'');
  const urlPattern=/https?:\/\/[^\s]+/g; let last=0,match;
  const addText=(chunk)=>{ if(chunk) container.appendChild(safeMessageTextWithMentions(chunk)); };
  while((match=urlPattern.exec(value))){
    const rawUrl=match[0].replace(/[)\].,،؛]+$/,'');
    const isFile=/\.(zip|whubtheme|pdf|docx?|xlsx?|pptx?|apk|mp3|mp4)(\?|#|$)/i.test(rawUrl);
    addText(value.slice(last,match.index));
    if(isFile){
      const isTheme=/theme|\.whubtheme/i.test(rawUrl);
      const card=document.createElement('a');
      card.className='message-link-file-card';card.href=rawUrl;card.target='_blank';card.rel='noopener';card.download='';
      const icon=document.createElement('span');icon.className='message-link-file-icon';
      icon.innerHTML='<span class="material-icons-round">'+(isTheme?'folder_zip':'description')+'</span>';
      const info=document.createElement('span');info.className='message-link-file-info';
      const title=document.createElement('b');title.textContent=isTheme?'ملف الثيم ZIP':'ملف مرفق';
      const sub=document.createElement('small');sub.textContent='اضغط لتنزيل الملف';
      info.append(title,sub);
      const arrow=document.createElement('span');arrow.className='material-icons-round message-link-file-arrow';arrow.textContent='download';
      card.append(icon,info,arrow);container.appendChild(card);
    }else{
      const link=document.createElement('a');link.className='message-inline-link';link.href=rawUrl;link.target='_blank';link.rel='noopener';link.textContent=rawUrl;
      container.appendChild(link);
    }
    last=match.index+rawUrl.length;
  }
  addText(value.slice(last));
}

function renderMessage(message){
  const voiceEvent = parseVoiceCallEvent(message);
  if(voiceEvent) return renderVoiceCallMessage(message,voiceEvent);
  const row = document.createElement('article');
  const mine = Boolean(currentUser && String(message.userId) === String(currentUser.id));

  row.className = `message-row ${mine ? 'mine' : ''}`;
  row.dataset.id = String(message.id);

  const user = message.user || {};
  const stack = document.createElement('div');
  stack.className = 'message-stack';

  const meta = document.createElement('div');
  meta.className = 'message-meta';

  const name = document.createElement('b');
  name.textContent = user.name || 'عضو';

  // زر صغير بجانب اسم مرسل الرسالة في الغرفة العامة.
  const messageFollowButton = createFollowButton({
    id: String(message.userId || user.id || ''),
    name: user.name || 'عضو',
    username: user.username || '',
    avatarUrl: user.avatarUrl || ''
  }, 'message-follow-button');

  const time = document.createElement('time');
  time.textContent = timeOf(message.createdAt);
  if(messageFollowButton) meta.append(name, messageFollowButton, time);
  else meta.append(name, time);

  const bubble = document.createElement('div');
  const hasImage = Boolean(message.imageUrl) && !message.deleted;
  bubble.className = `message-bubble ${hasImage ? 'has-image' : ''}`;

  const hasFile = Boolean(message.fileUrl) && !message.deleted;
  bubble.className = `message-bubble ${hasImage ? 'has-image' : ''} ${hasFile ? 'has-file' : ''}`;

  if(message.deleted){
    bubble.textContent = 'تم حذف هذه الرسالة';
  }else if(hasFile){
    const link = document.createElement('a');
    link.className = 'message-file-card';
    link.href = message.fileUrl;
    link.target = '_blank';
    link.rel = 'noopener';
    link.download = message.fileName || '';
    const icon = document.createElement('div'); icon.className='message-file-icon'; icon.innerHTML=`<span class="material-icons-round">${fileIcon(message.fileName,message.fileType)}</span>`;
    const info = document.createElement('div'); info.className='message-file-info';
    const name = document.createElement('span'); name.className='message-file-name'; name.textContent=message.fileName || 'ملف';
    const meta = document.createElement('div'); meta.className='message-file-meta';
    const type = document.createElement('span'); type.className='message-file-type'; type.textContent=fileTypeLabel(message.fileName,message.fileType);
    const size = document.createElement('span'); size.className='message-file-size'; size.textContent=formatFileSize(message.fileSize);
    meta.append(type,size); info.append(name,meta); link.append(icon,info); bubble.appendChild(link);
    const caption = String(message.text || '').trim();
    if(caption){ const captionEl=document.createElement('div'); captionEl.className='message-image-caption'; appendMessageTextWithFileCards(captionEl,caption); bubble.appendChild(captionEl); }
  }else if(hasImage){
    const imageWrap = document.createElement('div');
    imageWrap.className = 'message-image-wrap';

    const image = document.createElement('img');
    image.className = 'message-image';
    image.src = message.imageUrl;
    image.alt = 'صورة مرسلة';
    image.loading = 'lazy';
    image.decoding = 'async';

    imageWrap.appendChild(image);

    const caption = String(message.text || '').trim();
    if(caption){
      const captionEl = document.createElement('div');
      captionEl.className = 'message-image-caption';
      appendMessageTextWithFileCards(captionEl,caption);
      imageWrap.appendChild(captionEl);
    }

    bubble.appendChild(imageWrap);
  }else{
    appendMessageTextWithFileCards(bubble,String(message.text || ''));
  }

  if(message.replyTo){
    const quote = document.createElement('button');
    quote.type = 'button';
    quote.className = 'message-reply-quote';
    quote.dataset.replyTargetId = String(message.replyTo.id || message.replyToId || '');
    quote.setAttribute('aria-label','الانتقال إلى الرسالة الأصلية');

    const quoteAccent = document.createElement('span');
    quoteAccent.className = 'message-reply-accent';

    const quoteBody = document.createElement('span');
    quoteBody.className = 'message-reply-body';

    const quoteName = document.createElement('b');
    quoteName.className = 'message-reply-name';
    quoteName.textContent = message.replyTo.user?.name || 'عضو';

    const quoteText = document.createElement('span');
    quoteText.className = 'message-reply-text';
    quoteText.textContent = messagePreviewText(message.replyTo);

    quoteBody.append(quoteName,quoteText);
    quote.append(quoteAccent,quoteBody);

    quote.addEventListener('click',event => {
      event.stopPropagation();
      scrollToMessage(message.replyTo.id || message.replyToId);
    });

    stack.append(quote);
  }

  stack.append(meta,bubble);
  if(message.sending){
    row.classList.add('is-pending');
    const status=document.createElement('small');
    status.className='message-send-status';
    status.textContent='جارٍ الإرسال…';
    stack.appendChild(status);
  }else{
    setupMessageReactionUI(message,stack,meta);
  }

  row.innerHTML = avatarMarkup(user);
  row.append(stack);

  if(!message.sending) bindMessageLongPress(row,message);

  return row;
}
function voiceCallEndKey(message){
  const event=parseVoiceCallEvent(message);
  return event?.type==='end'?String(event.callId||''):'';
}

function dedupeVoiceCallEndMessages(messages){
  const output=[];
  const positions=new Map();
  (messages||[]).forEach(message=>{
    const key=voiceCallEndKey(message);
    if(!key){output.push(message);return;}
    if(positions.has(key))output[positions.get(key)]=message;
    else{positions.set(key,output.length);output.push(message);}
  });
  return output;
}

function communityMessageText(message){
  return String(message?.text||message?.content||'').trim();
}

function normalizeCommunityTopic(value){
  return String(value||'').normalize('NFKC').toLocaleLowerCase('ar')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'')
    .replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
    .replace(/^#+/,'').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
}

const COMMUNITY_TOPIC_STOPWORDS=new Set([
  'من','في','على','الى','إلى','عن','مع','هذا','هذه','ذلك','تلك','هناك','هنا','هو','هي','انا','أنا','انت','أنت','نحن',
  'كان','كانت','يكون','تكون','كل','بعض','أي','او','أو','اذا','إذا','ثم','قد','لا','لم','لن','ما','ماذا','كيف','متى',
  'مرحبا','مرحباً','اهلا','أهلا','السلام','عليكم','صباح','مساء','بخير','شكرا','شكراً','الله','يعطيك','العافية','تمام',
  'جدا','جداً','اريد','أريد','ممكن','فضلا','رجاء','شكرا','عليكم','ان','أن','إن','لي','لك','له','لها','بعد','قبل',
  'wallpaperhub','wallpaper','hub','https','http','www','com'
]);

function getTrendingCommunityTopics(){
  const counts=new Map();
  const recent=dedupeVoiceCallEndMessages(communityMessagesCache).slice(-100);
  recent.forEach(message=>{
    if(message.deleted||parseVoiceCallEvent(message))return;
    const text=communityMessageText(message);
    if(!text)return;
    const hashtags=[...text.matchAll(/#([\p{L}\p{N}][\p{L}\p{N}_-]{1,39})/gu)].map(match=>match[1]);
    const words=hashtags.length?hashtags:(text.match(/[\p{L}\p{N}][\p{L}\p{N}_-]{2,27}/gu)||[]);
    const perMessage=new Set();
    words.forEach(raw=>{
      const key=normalizeCommunityTopic(raw);
      if(!key||key.length<2||COMMUNITY_TOPIC_STOPWORDS.has(key)||perMessage.has(key))return;
      if(!hashtags.length&&/^\d+$/.test(key))return;
      perMessage.add(key);
      const existing=counts.get(key)||{key,label:String(raw).replace(/^#/,'').replace(/[_-]+/g,' '),count:0,lastActivity:0};
      existing.count+=1;
      existing.lastActivity=Math.max(existing.lastActivity,Date.parse(message.createdAt||'')||0);
      counts.set(key,existing);
    });
  });
  return [...counts.values()].filter(item=>item.count>=2).sort((a,b)=>b.count-a.count||b.lastActivity-a.lastActivity).slice(0,8);
}

function messageMatchesCommunityTopic(message,topic){
  if(!topic||parseVoiceCallEvent(message))return false;
  return normalizeCommunityTopic(communityMessageText(message)).includes(String(topic.key||''));
}

function renderTopicFilterBar(){
  const bar=$('#topicFilterBar');
  if(!bar)return;
  bar.classList.toggle('hidden',!activeCommunityTopic);
  if(activeCommunityTopic)$('#topicFilterLabel').textContent='#'+activeCommunityTopic.label;
}

function renderGeneralCommunityFeed(shouldScroll=false){
  const messages=dedupeVoiceCallEndMessages(communityMessagesCache)
    .filter(message=>!activeCommunityTopic||messageMatchesCommunityTopic(message,activeCommunityTopic));
  feed.replaceChildren();
  if(!messages.length){
    const empty=document.createElement('article');
    empty.className='welcome';
    const icon=document.createElement('div');icon.className='welcome-icon';
    icon.innerHTML='<span class="material-icons-round">'+(activeCommunityTopic?'tag':'forum')+'</span>';
    const title=document.createElement('h2');
    title.textContent=activeCommunityTopic?'لا توجد رسائل لهذا الموضوع بعد':'أهلاً بك في المجتمع';
    const copy=document.createElement('p');
    copy.textContent=activeCommunityTopic
      ? 'لم نعثر على نقاشات مطابقة لهذا الموضوع في الرسائل المحمّلة.'
      : 'شارك أفكارك واكتشف خلفيات جديدة وتحدث مع محبي WallpaperHub.';
    empty.append(icon,title,copy);
    feed.appendChild(empty);
  }else{
    messages.forEach(message=>feed.appendChild(renderMessage(message)));
    refreshVoiceCallMessages();
  }
  renderTopicFilterBar();
  updateMessageCount();
  if(shouldScroll)feed.scrollTop=feed.scrollHeight;
}

function renderTrendingTopics(){
  const list=$('#trendingTopicsList');
  if(!list)return;
  list.replaceChildren();
  const topics=getTrendingCommunityTopics();
  if(!topics.length){
    const empty=document.createElement('div');
    empty.className='trending-empty';
    empty.textContent='لم تظهر مواضيع متكررة بعد. ابدأ نقاشاً أو أضف وسماً مثل #خلفيات_طبيعة إلى رسالتك.';
    list.appendChild(empty);
    return;
  }
  topics.forEach(topic=>{
    const button=document.createElement('button');
    button.type='button';button.className='trending-topic-button';
    button.setAttribute('aria-label','عرض نقاشات '+topic.label);
    const label=document.createElement('b');label.textContent='#'+topic.label;
    const count=document.createElement('small');count.textContent=topic.count+' نقاشات';
    button.append(label,count);
    button.addEventListener('click',()=>{
      activeCommunityTopic=topic;
      showTab('general');
      renderGeneralCommunityFeed(true);
    });
    list.appendChild(button);
  });
}

function hasMessage(id){
  return Boolean(id && (
    communityMessagesCache.some(message=>String(message?.id)===String(id)) ||
    feed.querySelector(`[data-id="${CSS.escape(String(id))}"]`)
  ));
}

function addRealtimeMessage(message){
  if(!message?.id||hasMessage(message.id))return;
  const incomingVoiceEnd=voiceCallEndKey(message);
  if(incomingVoiceEnd&&communityMessagesCache.some(item=>voiceCallEndKey(item)===incomingVoiceEnd))return;

  communityMessagesCache.push(message);
  if(activeTab==='general'&&(!activeCommunityTopic||messageMatchesCommunityTopic(message,activeCommunityTopic))){
    const welcome=feed.querySelector('.welcome');if(welcome)welcome.remove();
    feed.appendChild(renderMessage(message));
    refreshVoiceCallMessages();
    feed.scrollTop=feed.scrollHeight;
  }
  updateMessageCount();
  refreshMemberFollowStates().catch(()=>{});
  if(activeTab==='files')renderSharedFiles();
  renderTrendingTopics();
}

function removeRealtimeMessage(id){
  const element=feed.querySelector(`[data-id="${CSS.escape(String(id))}"]`);
  if(element)element.remove();
  communityMessagesCache=communityMessagesCache.filter(message=>String(message?.id)!==String(id));
  if(activeTab==='general')renderGeneralCommunityFeed(false);
  else updateMessageCount();
  if(activeTab==='files')renderSharedFiles();
  renderTrendingTopics();
}

async function loadMessages(){
  const result=await fetchJson('/api/community/messages?limit=100');
  const messages=dedupeVoiceCallEndMessages(
    (Array.isArray(result.messages)?result.messages:[]).filter(isVisibleAfterPersonalClear).slice().reverse()
  );
  communityMessagesCache=messages;
  renderGeneralCommunityFeed(true);
  renderTrendingTopics();
  refreshMemberFollowStates().catch(()=>{});
}

function subscribeToMessages(){
  if(!supabaseClient) return;

  if(realtimeChannel){
    supabaseClient.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }

  clearTimeout(reconnectTimer);

  realtimeChannel = supabaseClient
    .channel('community-messages-live')
    .on('postgres_changes',{
      event:'INSERT',
      schema:'public',
      table:'community_messages'
    },async payload => {
      const row = payload?.new;
      if(!row?.id || hasMessage(row.id)) return;
      if(!isVisibleAfterPersonalClear({createdAt:row.created_at})) return;

      try{
        const result = await fetchJson(
          `/api/community/messages/${encodeURIComponent(row.id)}`
        );
        if(result?.message){
          addRealtimeMessage(result.message);
          if(document.visibilityState === 'visible') markCommunitySectionRead();
        }
      }catch(_error){
        // The INSERT already exists. Refresh is only a fallback.
        loadMessages().catch(()=>{});
      }
    })
    .on('postgres_changes',{
      event:'DELETE',
      schema:'public',
      table:'community_messages'
    },payload => {
      removeRealtimeMessage(payload?.old?.id);
    })
    .subscribe(status => {
      if(status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'){
        reconnectTimer = setTimeout(() => subscribeToMessages(),5000);
      }
    });
}

function subscribeToMessageInteractions(){
  if(!supabaseClient)return;
  if(pinnedMessageChannel)supabaseClient.removeChannel(pinnedMessageChannel);
  if(reactionsChannel)supabaseClient.removeChannel(reactionsChannel);
  pinnedMessageChannel=supabaseClient.channel('community-pinned-message-live')
    .on('postgres_changes',{event:'*',schema:'public',table:'community_pinned_messages'},()=>loadPinnedMessage())
    .subscribe();
  reactionsChannel=supabaseClient.channel('community-reactions-live')
    .on('postgres_changes',{event:'*',schema:'public',table:'community_message_reactions'},payload=>{
      const id=payload?.new?.message_id||payload?.old?.message_id;if(id)refreshMessageReactions(String(id));
    }).subscribe();
}

async function deleteMessage(id, element){
  const ok = window.confirm('حذف هذه الرسالة؟');
  if(!ok) return;

  try{
    const result = await fetchJson(
      `/api/community/messages/${encodeURIComponent(id)}`,
      {method:'DELETE',headers:await authHeaders()}
    );

    if(result.success){
      element.remove();
      showToast('تم حذف الرسالة');
      updateMessageCount();
    }
  }catch(error){
    showToast(error.message);
  }
}

function formatFileSize(bytes){
  const size = Number(bytes) || 0;
  if(size < 1024) return `${size} B`;
  if(size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10240 ? 1 : 0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

function fileTypeLabel(name, mime){
  const value = String(name || '').toLowerCase();
  const ext = value.includes('.') ? value.split('.').pop().slice(0, 8) : '';
  if(ext) return ext.toUpperCase();
  if(String(mime || '').includes('/')) return String(mime).split('/').pop().toUpperCase();
  return 'FILE';
}

function fileIcon(name, mime){
  const ext = String(name || '').toLowerCase().split('.').pop();
  const m = String(mime || '').toLowerCase();
  if(m.includes('pdf') || ext === 'pdf') return 'picture_as_pdf';
  if(/doc|word/.test(m) || ['doc','docx','odt'].includes(ext)) return 'description';
  if(/sheet|excel/.test(m) || ['xls','xlsx','csv','ods'].includes(ext)) return 'table_chart';
  if(/presentation|powerpoint/.test(m) || ['ppt','pptx','odp'].includes(ext)) return 'slideshow';
  if(m.startsWith('audio/') || ['mp3','wav','ogg','m4a'].includes(ext)) return 'audio_file';
  if(m.startsWith('video/') || ['mp4','webm','mov','mkv'].includes(ext)) return 'video_file';
  if(['zip','rar','7z','tar','gz'].includes(ext)) return 'folder_zip';
  if(['txt','md','json','xml','html','css','js'].includes(ext) || m.startsWith('text/')) return 'article';
  return 'insert_drive_file';
}

function prepareFileForChat(file){
  return new Promise((resolve,reject) => {
    if(!file) return reject(new Error('اختر ملفًا أولاً'));
    if(file.size > 10 * 1024 * 1024) return reject(new Error('حجم الملف كبير جدًا. الحد الأقصى 10MB.'));
    const blocked = /\.(exe|apk|bat|cmd|com|msi|scr|sh|ps1)$/i.test(String(file.name || ''));
    if(blocked) return reject(new Error('هذا النوع من الملفات غير مسموح به لأسباب أمنية.'));

    const reader = new FileReader();
    reader.onload = () => resolve({
      dataUrl: String(reader.result || ''),
      name: String(file.name || 'ملف'),
      mime: String(file.type || 'application/octet-stream'),
      size: Number(file.size || 0)
    });
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

function showPendingFile(data, previewSelector){
  const preview = $(previewSelector);
  if(!preview || !data) return;
  preview.classList.add('is-file');
  const card = $('.file-preview-card', preview);
  const icon = $('.file-preview-card .material-icons-round', preview);
  const name = $('.file-preview-name', preview);
  if(card) card.style.display = 'flex';
  if(icon) icon.textContent = fileIcon(data.name, data.mime);
  if(name) name.textContent = data.name;
  preview.classList.remove('hidden');
}

function clearFilePreview(previewSelector, imageSelector){
  const preview = $(previewSelector);
  const image = $(imageSelector);
  if(image) image.removeAttribute('src');
  if(preview){
    preview.classList.remove('is-file');
    preview.classList.add('hidden');
  }
}

function prepareAttachment(file){
  if(file?.type === 'image/gif'){
    return readFileAsDataUrl(file).then(dataUrl => ({
      kind:'image',
      dataUrl,
      animated:true,
      mime:file.type,
      name:file.name,
      size:file.size
    }));
  }

  if(file?.type?.startsWith('image/')){
    return prepareImageForChat(file).then(dataUrl => ({kind:'image',dataUrl}));
  }

  return prepareFileForChat(file).then(data => ({kind:'file',...data}));
}

function readFileAsDataUrl(file){
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف GIF'));
    reader.readAsDataURL(file);
  });
}

function prepareImageForChat(file){
  return new Promise((resolve,reject) => {
    if(!file.type || !file.type.startsWith('image/')){
      reject(new Error('اختر صورة فقط'));
      return;
    }

    if(file.size > 12 * 1024 * 1024){
      reject(new Error('حجم الصورة الأصلية كبير جدًا. الحد الأقصى 12MB.'));
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();

      img.onload = () => {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const width = Math.max(1, Math.round(img.naturalWidth * scale));
        const height = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if(!ctx){
          reject(new Error('تعذر تجهيز الصورة'));
          return;
        }

        ctx.drawImage(img,0,0,width,height);

        let quality = 0.84;
        let dataUrl = canvas.toDataURL('image/webp',quality);

        // Keep uploads reasonably small while preserving good mobile quality.
        for(let i=0;i<5 && dataUrl.length > 2_800_000;i++){
          quality -= 0.08;
          dataUrl = canvas.toDataURL('image/webp',Math.max(.5,quality));
        }

        if(dataUrl.length > 4_500_000){
          reject(new Error('تعذر ضغط الصورة إلى حجم مناسب. اختر صورة أصغر.'));
          return;
        }

        resolve(dataUrl);
      };

      img.onerror = () => reject(new Error('تعذر قراءة الصورة'));
      img.src = String(reader.result || '');
    };

    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    reader.readAsDataURL(file);
  });
}

function showPendingImage(dataUrl,previewSelector,imageSelector){
  const preview = $(previewSelector);
  const image = $(imageSelector);
  if(!preview || !image) return;
  image.src = dataUrl;
  preview.classList.remove('hidden');
}

function clearPendingImage(){
  pendingImageData = null;
  pendingFileData = null;
  clearFilePreview('#attachmentPreview','#attachmentPreviewImage');
}

function clearPendingPrivateImage(){
  pendingPrivateImageData = null;
  pendingPrivateFileData = null;
  clearFilePreview('#privateAttachmentPreview','#privateAttachmentPreviewImage');
}

function createCommunityClientMessageId(){
  const bytes=new Uint8Array(16);
  if(window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
  else for(let index=0;index<bytes.length;index++) bytes[index]=Math.floor(Math.random()*256);
  bytes[6]=(bytes[6]&0x0f)|0x40;
  bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
  return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}

function replacePendingCommunityMessage(localId,savedMessage){
  const index=communityMessagesCache.findIndex(message=>String(message?.id)===String(localId));
  if(index>=0) communityMessagesCache[index]=savedMessage;
  else if(!hasMessage(savedMessage?.id)) communityMessagesCache.push(savedMessage);

  const oldRow=feed.querySelector(`[data-id="${CSS.escape(String(localId))}"]`);
  if(oldRow) oldRow.replaceWith(renderMessage(savedMessage));
  else if(activeTab==='general'&&(!activeCommunityTopic||messageMatchesCommunityTopic(savedMessage,activeCommunityTopic))){
    const welcome=feed.querySelector('.welcome');if(welcome)welcome.remove();
    feed.appendChild(renderMessage(savedMessage));
    feed.scrollTop=feed.scrollHeight;
  }
  updateMessageCount();
  renderTrendingTopics();
  if(activeTab==='files') renderSharedFiles();
}

function removePendingCommunityMessage(localId){
  communityMessagesCache=communityMessagesCache.filter(message=>String(message?.id)!==String(localId));
  feed.querySelector(`[data-id="${CSS.escape(String(localId))}"]`)?.remove();
  if(activeTab==='general') renderGeneralCommunityFeed(false);
  else updateMessageCount();
  if(activeTab==='files') renderSharedFiles();
  renderTrendingTopics();
}

async function sendMessage(){
  const content=input.value.trim();
  const imageData=pendingImageData||null;
  const fileData=pendingFileData?{...pendingFileData}:null;
  const replySnapshot=activeReply?{...activeReply,user:{...(activeReply.user||{})}}:null;
  if((!content&&!imageData&&!fileData)||!currentUser||send.disabled) return;
  if(!ensureCommunityPermission('write')) return;

  const clientMessageId=createCommunityClientMessageId();
  const metadata=currentUser.user_metadata||{};
  const ownProfile=membersCache.find(member=>String(member?.id||'')===String(currentUser.id))||{};
  const senderName=String(ownProfile.name||metadata.full_name||metadata.name||metadata.username||currentUser.email?.split('@')[0]||'عضو');
  const senderAvatar=safeAvatarUrl(ownProfile.avatarUrl||metadata.avatar_url||metadata.avatarUrl||metadata.picture||'');
  const localMessage={
    id:clientMessageId,
    userId:String(currentUser.id),
    text:content||(fileData?`📎 ${fileData.name||'ملف'}`:''),
    imageUrl:imageData||'',
    fileName:fileData?.name||'',
    fileType:fileData?.mime||'',
    fileSize:Number(fileData?.size||0),
    createdAt:new Date().toISOString(),
    replyToId:replySnapshot?.id?String(replySnapshot.id):null,
    replyTo:replySnapshot,
    user:{id:String(currentUser.id),name:senderName,username:String(ownProfile.username||metadata.username||''),avatarUrl:senderAvatar},
    sending:true
  };

  // Show the message immediately while the server verifies and stores it.
  addRealtimeMessage(localMessage);
  input.value='';
  clearPendingImage();
  clearReplyTarget();
  input.focus();

  try{
    const result=await fetchJson('/api/community/messages',{
      method:'POST',
      headers:{
        'Content-Type':'application/json',
        ...(await authHeaders())
      },
      body:JSON.stringify({
        clientMessageId,
        content,
        imageData,
        fileData,
        replyToId:replySnapshot?.id?String(replySnapshot.id):null
      })
    });

    if(result?.message) replacePendingCommunityMessage(clientMessageId,result.message);
    else{
      removePendingCommunityMessage(clientMessageId);
      if(!result?.duplicate) throw new Error('لم يؤكد الخادم حفظ الرسالة');
    }
  }catch(error){
    try{
      const recovered=await fetchJson(`/api/community/messages/${encodeURIComponent(clientMessageId)}`,{headers:await authHeaders()});
      if(recovered?.message){
        replacePendingCommunityMessage(clientMessageId,recovered.message);
        showToast('تم إرسال الرسالة');
        return;
      }
    }catch(_recoveryError){}
    removePendingCommunityMessage(clientMessageId);
    if(!input.value.trim()&&!pendingImageData&&!pendingFileData){
      input.value=content;
      if(imageData){pendingImageData=imageData;showPendingImage(imageData,'#attachmentPreview','#attachmentPreviewImage');}
      if(fileData){pendingFileData=fileData;showPendingFile(fileData,'#attachmentPreview');}
    }
    showToast(error.message||'تعذر إرسال الرسالة');
  }finally{
    updateComposerState();
  }
}
form.addEventListener('submit',event => {
  event.preventDefault();
  sendMessage();
});

input.addEventListener('keydown',event => {
  if(event.key === 'Enter' && !event.shiftKey){
    event.preventDefault();
    sendMessage();
  }
});

function updateProfileCard(){
  const user = currentUser;
  const metadata = user?.user_metadata || {};
  const profile = membersCache.find(member => String(member?.id || '') === String(user?.id || '')) || {};
  const name = String(
    profile.name && profile.name !== 'عضو' ? profile.name :
    metadata.full_name || metadata.name || metadata.user_name ||
    user?.email?.split('@')[0] || 'عضو في المجتمع'
  );
  const avatar = String(
    profile.avatarUrl || metadata.avatar_url || metadata.avatarUrl || metadata.picture || ''
  ).trim();

  const nameNode = $('#profileName');
  const subtitleNode = $('#profileSubtitle');
  if(nameNode) nameNode.textContent = name;
  if(subtitleNode) subtitleNode.textContent = user ? (user.email || 'عضو في مجتمع WallpaperHub') : 'سجّل الدخول للمشاركة';

  const setAvatar = (target, size) => {
    if(!target) return;
    target.replaceChildren();
    if(avatar){
      const image = document.createElement('img');
      image.src = avatar;
      image.alt = '';
      image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.style.cssText = `width:100%;height:100%;object-fit:cover;border-radius:50%;${size ? `max-width:${size}px;max-height:${size}px;` : ''}`;
      image.addEventListener('error', () => { target.replaceChildren(document.createTextNode(initials(name))); }, {once:true});
      target.appendChild(image);
    }else{
      target.textContent = initials(name);
    }
  };
  setAvatar($('#profileAvatar'));
}

function updateMessageCount(){
  const count = feed.querySelectorAll('.message-row').length;
  const statNode=$('#statMessages'); if(statNode) statNode.textContent=String(count);
}

function createFollowButton(member, extraClass=''){
  const uid = String(member?.id || '');
  if(!uid) return null;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `member-follow-button ${extraClass}`.trim();
  button.textContent = '+ متابعة';
  button.setAttribute('aria-label', `متابعة ${member.name || 'العضو'}`);
  button.dataset.followUserId = uid;
  button.classList.toggle('hidden', Boolean(currentUser && uid === String(currentUser.id)));
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    handleFollowButtonClick(member, button);
  });
  updateMemberFollowButton(button, uid);
  return button;
}

async function handleFollowButtonClick(member, button){
  if(!currentUser){ showToast('سجّل الدخول أولًا لمتابعة الأعضاء'); return; }
  const uid = String(member?.id || button?.dataset.followUserId || '');
  if(!uid || uid === String(currentUser.id) || !button || button.disabled) return;
  button.disabled = true;
  button.classList.add('is-loading');
  try{
    const result = await fetchJson(`/api/users/${encodeURIComponent(uid)}/follow`, {
      method:'POST',
      headers:{'Content-Type':'application/json', ...(await authHeaders())},
      body:JSON.stringify({})
    });
    const oldState = memberFollowState.get(uid) || {};
    memberFollowState.set(uid, {isFollowing:Boolean(result.is_following), isFollower:Boolean(oldState.isFollower), canFollow:true});
    document.querySelectorAll('.member-follow-button').forEach(otherButton => {
      if(String(otherButton.dataset.followUserId) === uid) updateMemberFollowButton(otherButton, uid);
    });
    showToast(result.is_following ? `أصبحت تتابع ${member.name || 'هذا العضو'}` : 'تم إلغاء المتابعة');
  }catch(error){
    showToast(error.message || 'تعذرت متابعة العضو');
  }finally{
    button.disabled = false;
    button.classList.remove('is-loading');
  }
}

function memberElement(member){
  const item = document.createElement('div');
  item.className = 'member-item';
  item.dataset.name = `${member.name || ''} ${member.username || ''}`.toLowerCase();
  item.dataset.userId = String(member.id || '');

  const avatar = document.createElement('div');
  avatar.className = 'member-avatar';
  const avatarUrl = String(member.avatarUrl || '').trim();
  if(avatarUrl){
    const image = document.createElement('img');
    image.src = avatarUrl;
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => { avatar.replaceChildren(document.createTextNode(initials(member.name))); }, {once:true});
    avatar.appendChild(image);
  }else avatar.textContent = initials(member.name);

  const info = document.createElement('div');
  info.className = 'member-info';
  const nameLine = document.createElement('div');
  nameLine.className = 'member-name-line';
  const name = document.createElement('b');
  name.textContent = member.name || 'عضو';
  nameLine.appendChild(name);

  const username = document.createElement('small');
  username.className = 'member-username';
  username.textContent = member.username ? '@' + member.username : 'عضو في المجتمع';
  const presence = document.createElement('small');
  presence.className = 'member-presence-label';
  const isOnline = communityOnlineIds.has(String(member.id));
  presence.innerHTML = '<i class="member-presence-dot '+(isOnline?'is-online':'is-offline')+'"></i><span></span>';
  presence.querySelector('span').textContent = isOnline ? 'متصل الآن' : memberLastSeenLabel(member);
  info.append(nameLine, username, presence);

  const followButton = createFollowButton(member);

  const online = document.createElement('i');
  online.className = 'member-online' + (communityOnlineIds.has(String(member.id)) ? ' is-online' : ' is-offline');
  const messageButton = document.createElement('button');
  messageButton.type = 'button';
  messageButton.className = 'member-message-button';
  messageButton.setAttribute('aria-label', 'مراسلة خاصة');
  const icon = document.createElement('span');
  icon.className = 'material-icons-round';
  icon.textContent = 'chat_bubble';
  messageButton.appendChild(icon);
  nameLine.appendChild(followButton);
  item.append(avatar, info, online, messageButton);
  updateMemberFollowButton(followButton, String(member.id || ''));

  messageButton.addEventListener('click', event => {
    event.stopPropagation();
    openPrivateChat(member);
  });
  item.addEventListener('click', () => openPrivateChat(member));
  return item;
}

function updateMemberFollowButton(button, uid){
  if(!button) return;
  const ownAccount = Boolean(currentUser && String(currentUser.id) === String(uid));
  const state = memberFollowState.get(String(uid)) || {};
  const isFollowing = typeof state === 'boolean' ? state : Boolean(state?.isFollowing);
  const canFollow = state?.canFollow !== false || isFollowing;
  button.classList.toggle('hidden', ownAccount);
  button.classList.toggle('is-following', isFollowing);
  button.disabled = !canFollow;
  button.innerHTML = isFollowing
    ? '<span class="material-icons-round" aria-hidden="true">check</span><span>تتابعه</span>'
    : '<span class="material-icons-round" aria-hidden="true">person_add_alt_1</span><span>متابعة</span>';
  button.setAttribute('aria-pressed',String(isFollowing));
  button.title = canFollow ? (isFollowing ? 'إلغاء المتابعة' : 'متابعة العضو') : 'صاحب الحساب لا يستقبل متابعات';

}

async function refreshMemberFollowStates(){
  if(memberFollowRefreshPromise)return memberFollowRefreshPromise;
  memberFollowRefreshPromise=(async()=>{
    const targetMap=new Map();
    [...membersCache,...communityMessagesCache.map(message=>({id:String(message.userId||message.user?.id||''),name:message.user?.name||'عضو'}))].forEach(member=>{
      const uid=String(member?.id||'');
      if(uid&&(!currentUser||uid!==String(currentUser.id))&&!targetMap.has(uid))targetMap.set(uid,member);
    });
    const ids=[...targetMap.keys()].slice(0,50);
    if(currentUser&&ids.length){
      try{
        const result=await fetchJson('/api/users/follow-states?ids='+encodeURIComponent(ids.join(',')),{headers:await authHeaders()});
        (result.states||[]).forEach(item=>memberFollowState.set(String(item.user_id),{
          isFollowing:Boolean(item.is_following),isFollower:Boolean(item.is_follower),canFollow:item.can_follow!==false
        }));
      }catch(error){console.warn('MEMBER FOLLOW STATE ERROR:',error?.message||error);}
    }else if(!currentUser){memberFollowState.clear();}
    document.querySelectorAll('.member-follow-button').forEach(button=>updateMemberFollowButton(button,button.dataset.followUserId));
  })();
  try{await memberFollowRefreshPromise;}
  finally{memberFollowRefreshPromise=null;}
}

function unreadCountFor(memberId){
  const conversation = privateConversationsCache.find(item =>
    String(item.otherUser?.id || '') === String(memberId));
  return Number(conversation?.unreadCount || 0);
}

function memberLastSeenLabel(member){
  const seen=member.lastSeenAt?new Date(member.lastSeenAt).getTime():0;
  if(!seen||Number.isNaN(seen))return 'غير متصل';
  const mins=Math.max(0,Math.floor((Date.now()-seen)/60000));
  if(mins<1)return 'كان متصلاً منذ لحظات';
  if(mins<60)return `كان متصلاً منذ ${mins} دقيقة`;
  const hours=Math.floor(mins/60);
  if(hours<24)return `كان متصلاً منذ ${hours} ساعة`;
  return `كان متصلاً منذ ${Math.floor(hours/24)} يوم`;
}
function ensureCommunityPresence(){
  if(communityPresenceChannel||!supabaseClient||!currentUser)return;
  communityPresenceChannel=supabaseClient.channel('community-members-presence',{config:{presence:{key:String(currentUser.id)}}});
  const sync=()=>{
    const state=communityPresenceChannel.presenceState()||{};
    communityOnlineIds=new Set(Object.values(state).flat().map(p=>String(p.user_id||'')).filter(Boolean));
    renderOnlineMembers();renderAllMembers();
  };
  communityPresenceChannel.on('presence',{event:'sync'},sync).subscribe(async status=>{
    if(status==='SUBSCRIBED')await communityPresenceChannel.track({user_id:String(currentUser.id),at:Date.now()}).catch(()=>{});
  });
}
function renderOnlineMembers(){
  const preview = $('#membersPreview');
  if(!preview) return;
  preview.innerHTML = '';
  const online = membersCache.filter(member => communityOnlineIds.has(String(member.id))).slice(0,14);
  if(!online.length){
    preview.innerHTML = '<div class="mini-loading">لا يوجد أعضاء متصلون الآن.</div>';
    return;
  }
  online.forEach(member => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'online-member';
    item.setAttribute('aria-label','مراسلة ' + (member.name || 'عضو'));
    const avatar = document.createElement('span');
    avatar.className = 'online-avatar';
    const avatarUrl = String(member.avatarUrl || '').trim();
    if(avatarUrl){
      const image = document.createElement('img');
      image.src = avatarUrl; image.alt = ''; image.loading = 'lazy';
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error',() => {
        avatar.querySelector('img')?.remove();
        avatar.prepend(document.createTextNode(initials(member.name)));
      },{once:true});
      avatar.appendChild(image);
    }else avatar.appendChild(document.createTextNode(initials(member.name)));
    const dot = document.createElement('i');
    dot.className = 'online-presence-dot';
    avatar.appendChild(dot);
    const unread = unreadCountFor(member.id);
    if(unread > 0){
      const badge = document.createElement('b');
      badge.className = 'online-unread-badge';
      badge.textContent = unread > 99 ? '99+' : String(unread);
      avatar.appendChild(badge);
    }
    const name = document.createElement('small');
    name.textContent = (member.name || 'عضو').split(' ')[0];
    item.append(avatar,name);
    item.addEventListener('click',() => openPrivateChat(member));
    preview.appendChild(item);
  });
}

async function loadMembers(){
  const preview = $('#membersPreview');
  preview.innerHTML = '<div class="mini-loading">جاري تحميل الأعضاء...</div>';

  try{
    const result = await fetchJson('/api/community/members?limit=50');
    membersCache = Array.isArray(result.members) ? result.members : [];
    memberFollowState.clear();

    const statMembersNode=$('#statMembers'); if(statMembersNode) statMembersNode.textContent=String(membersCache.length);

    ensureCommunityPresence();
    renderOnlineMembers();renderAllMembers();

    if(!membersCache.length){
      preview.innerHTML = '<div class="mini-loading">لا يوجد أعضاء لعرضهم بعد.</div>';
    }
    // استدعاء ثانٍ يضمن تحديث أعضاء القائمة حتى لو بدأ طلب حالة رسائل الدردشة بالتزامن.
    await refreshMemberFollowStates();
    if(membersCache.length) await refreshMemberFollowStates();
  }catch(error){
    const errorNode = document.createElement('div'); errorNode.className = 'mini-loading'; errorNode.textContent = error.message || 'تعذر تحميل الأعضاء'; preview.replaceChildren(errorNode);
  }
}

function renderAllMembers(){
  const target = $('#allMembers');
  target.innerHTML = '';

  if(!membersCache.length){
    target.innerHTML = '<div class="mini-loading">لا توجد بيانات أعضاء متاحة.</div>';
    return;
  }

  membersCache.forEach(member => {
    if(currentUser && String(member.id) === String(currentUser.id)) return;
    target.appendChild(memberElement(member));
  });
}

function renderPrivateConversations(){
  const target = $('#privateConversations');
  if(!target) return;
  target.innerHTML = '';

  if(!privateConversationsCache.length){
    target.innerHTML = '<div class="mini-loading">لا توجد محادثات خاصة بعد. اختر عضوًا لبدء محادثة.</div>';
    return;
  }

  privateConversationsCache.forEach(conversation => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'private-conversation';

    const avatar = safeAvatarUrl(conversation.otherUser?.avatarUrl);
    const image = avatar
      ? `<img src="${escapeHtml(avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : initials(conversation.otherUser?.name);

    item.innerHTML = `
      <div class="private-conversation-avatar">${image}</div>
      <div class="private-conversation-info">
        <b></b>
        <small></small>
      </div>
      <time class="private-conversation-time"></time>
    `;
    $('.private-conversation-info b',item).textContent = conversation.otherUser?.name || 'عضو';
    $('.private-conversation-info small',item).textContent = privateChatSettings.hideInboxPreview
      ? 'محادثة خاصة'
      : (conversation.lastMessage?.text || (conversation.lastMessage?.imageUrl ? '📷 صورة' : (conversation.lastMessage?.fileUrl ? '📎 ' + (conversation.lastMessage?.fileName || 'ملف') : 'ابدأ محادثة خاصة')));
    $('.private-conversation-time',item).textContent =
      conversation.lastMessage?.createdAt ? timeOf(conversation.lastMessage.createdAt) : '';

    item.addEventListener('click',() => {
      openPrivateChat(conversation.otherUser, conversation.id);
    });
    target.appendChild(item);
  });
}


function privateAvatarMarkup(user){
  const avatar=safeAvatarUrl(user?.avatarUrl || user?.avatar_url || user?.picture || user?.avatar);
  return avatar
    ? '<img src="' + escapeHtml(avatar) + '" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer">'
    : escapeHtml(initials(user?.name || user?.full_name || user?.username));
}
function privateCurrentUserProfile(){
  const metadata=currentUser?.user_metadata || {};
  return {
    id:String(currentUser?.id || ''),
    name:String(metadata.full_name || metadata.name || metadata.username || currentUser?.email?.split('@')[0] || 'أنت'),
    username:String(metadata.username || metadata.user_name || ''),
    avatarUrl:String(metadata.avatar_url || metadata.picture || metadata.avatar || '')
  };
}
function createPrivateMessageAvatar(user){
  const avatar=document.createElement('div');
  avatar.className='private-message-avatar';
  avatar.setAttribute('aria-label',String(user?.name || 'صورة العضو'));
  const url=safeAvatarUrl(user?.avatarUrl || user?.avatar_url || user?.picture || user?.avatar);
  if(url){
    const image=document.createElement('img');
    image.src=url;image.alt='';image.loading='eager';image.decoding='async';image.referrerPolicy='no-referrer';
    image.addEventListener('error',()=>{
      image.remove();
      avatar.textContent=initials(user?.name || user?.full_name || user?.username);
      avatar.classList.add('is-fallback');
    },{once:true});
    avatar.appendChild(image);
  }else{
    avatar.textContent=initials(user?.name || user?.full_name || user?.username);
    avatar.classList.add('is-fallback');
  }
  return avatar;
}

const PRIVATE_CHAT_SETTINGS_DEFAULTS = {
  showVoiceCall:true,showVideoCall:true,showAvatars:true,showTimes:true,
  compactMessages:false,confirmDelete:true,hideInboxPreview:false,background:'default'
};
function privateChatSettingsKey(){
  return currentUser?.id ? 'wh-private-chat-settings:' + String(currentUser.id) : '';
}
function loadPrivateChatSettings(){
  let saved={};
  try{const key=privateChatSettingsKey();saved=key?JSON.parse(localStorage.getItem(key)||'{}'):{};}catch(_){}
  privateChatSettings={...PRIVATE_CHAT_SETTINGS_DEFAULTS,...(saved&&typeof saved==='object'?saved:{})};
  if(!['default','soft','night'].includes(privateChatSettings.background))privateChatSettings.background='default';
  applyPrivateChatSettings();
}
function savePrivateChatSettings(){
  try{const key=privateChatSettingsKey();if(key)localStorage.setItem(key,JSON.stringify(privateChatSettings));}
  catch(_){showToast('تعذر حفظ إعدادات المحادثة على هذا الجهاز');}
  applyPrivateChatSettings();
  renderPrivateConversations();
}
function applyPrivateChatSettings(){
  const voice=$('#privateVoiceCallButton'),video=$('#privateVideoCallButton');
  if(voice)voice.classList.toggle('hidden',!privateChatSettings.showVoiceCall);
  if(video)video.classList.toggle('hidden',!privateChatSettings.showVideoCall);
  document.body.classList.toggle('private-hide-message-avatars',!privateChatSettings.showAvatars);
  document.body.classList.toggle('private-hide-message-times',!privateChatSettings.showTimes);
  document.body.classList.toggle('private-compact-messages',Boolean(privateChatSettings.compactMessages));
  const feed=$('#privateFeed');
  if(feed)feed.dataset.chatBackground=privateChatSettings.background;
  const preview=$('#privateConversations');
  if(preview)preview.classList.toggle('hide-private-previews',Boolean(privateChatSettings.hideInboxPreview));
}
function openPrivateChatSettings(){
  const modal=$('#privateChatSettings');if(!modal)return;
  $('#privateSettingShowVoice').checked=Boolean(privateChatSettings.showVoiceCall);
  $('#privateSettingShowVideo').checked=Boolean(privateChatSettings.showVideoCall);
  $('#privateSettingShowAvatars').checked=Boolean(privateChatSettings.showAvatars);
  $('#privateSettingShowTimes').checked=Boolean(privateChatSettings.showTimes);
  $('#privateSettingCompact').checked=Boolean(privateChatSettings.compactMessages);
  $('#privateSettingConfirmDelete').checked=Boolean(privateChatSettings.confirmDelete);
  $('#privateSettingHidePreview').checked=Boolean(privateChatSettings.hideInboxPreview);
  $('#privateSettingBackground').value=privateChatSettings.background;
  modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');
}
function closePrivateChatSettings(){
  const modal=$('#privateChatSettings');if(!modal)return;
  modal.classList.add('hidden');modal.setAttribute('aria-hidden','true');
}
function changePrivateChatSetting(key,value){
  if(!Object.prototype.hasOwnProperty.call(PRIVATE_CHAT_SETTINGS_DEFAULTS,key))return;
  privateChatSettings[key]=value;savePrivateChatSettings();
}
function clearPrivateRealtime(){
  if(privateRealtimeChannel && supabaseClient){
    supabaseClient.removeChannel(privateRealtimeChannel);
  }
  privateRealtimeChannel = null;
}

async function openPrivateChat(member, conversationId = null){
  if(!currentUser){
    showToast('سجّل الدخول لبدء محادثة خاصة');
    return;
  }

  if(String(member?.id || '') === String(currentUser.id)){
    showToast('لا يمكنك بدء محادثة خاصة مع نفسك');
    return;
  }
  if(privateVideoCallState !== 'idle' && String(member?.id || '') !== String(privateVideoCallPeer?.id || '')){
    showToast('أنهِ المكالمة الحالية أولاً قبل فتح محادثة أخرى');
    return;
  }
  if(privateVideoCallState === 'idle' && privateVideoCallChannel && privateVideoCallConversationId &&
     conversationId && String(conversationId) !== String(privateVideoCallConversationId)){
    await clearPrivateVideoCallChannel();
  }
  privateVideoCallChatOpen = true;
  loadPrivateChatSettings();
  privateTarget = member;
  privateConversationId = conversationId;

  $('#privateUserAvatar').innerHTML = privateAvatarMarkup(member);
  $('#privateChatTitle').textContent = member?.name || 'عضو';
  $('#privateUserStatus').textContent = 'محادثة بينكما فقط';

  const overlay = $('#privateChatOverlay');
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden','false');
  document.body.classList.add('private-chat-open');

  if(!privateConversationId){
    try{
      const result = await fetchJson('/api/community/private/conversations',{
        method:'POST',
        headers:{
          'Content-Type':'application/json',
          ...(await authHeaders())
        },
        body:JSON.stringify({userId:String(member.id)})
      });
      privateConversationId = result.conversation?.id || null;
    }catch(error){
      closePrivateChat();
      showToast(error.message);
      return;
    }
  }

  privateVideoCallConversationId = String(privateConversationId || '');
  const videoButton = $('#privateVideoCallButton');
  const voiceButton = $('#privateVoiceCallButton');
  [videoButton,voiceButton].forEach(button=>{if(button)button.disabled=true;});
  subscribeToPrivateVideoCalls().then(()=>{
    [videoButton,voiceButton].forEach(button=>{if(button)button.disabled=false;});
  }).catch(error=>{
    [videoButton,voiceButton].forEach(button=>{
      if(button){button.disabled=true;button.title='خدمة المكالمات غير متاحة لهذه المحادثة حالياً';}
    });
    console.warn('PRIVATE CALL CHANNEL ERROR:',error?.message || error);
  });
  await loadPrivateMessages();
  subscribeToPrivateMessages();
  $('#privateMessage').focus();
}

function closePrivateChat(){
  closePrivateChatSettings();
  clearPrivateRealtime();
  privateVideoCallChatOpen = false;
  privateConversationId = null;
  privateTarget = null;
  const overlay = $('#privateChatOverlay');
  overlay.classList.add('hidden');
  overlay.setAttribute('aria-hidden','true');
  document.body.classList.remove('private-chat-open');
}

async function loadPrivateMessages(){
  const target = $('#privateFeed');
  if(!privateConversationId) return;

  try{
    const result = await fetchJson(
      `/api/community/private/messages/${encodeURIComponent(privateConversationId)}?limit=100`,
      {headers:await authHeaders()}
    );

    target.innerHTML = '';

    if(!Array.isArray(result.messages) || !result.messages.length){
      target.innerHTML = `
        <div class="private-empty">
          <div class="private-empty-icon"><span class="material-icons-round">lock</span></div>
          <h3>ابدأ المحادثة</h3>
          <p>هذه الرسائل خاصة بينك وبين ${privateTarget?.name || 'العضو'} فقط.</p>
        </div>`;
      return;
    }

    result.messages.forEach(message => target.appendChild(renderPrivateMessage(message)));
    target.scrollTop = target.scrollHeight;
  }catch(error){
    showToast(error.message);
  }
}

function renderPrivateMessage(message){
  const row = document.createElement('article');
  const mine = Boolean(currentUser && String(message.senderId) === String(currentUser.id));
  row.className = `private-message-row ${mine ? 'mine' : ''}`;
  row.dataset.id = String(message.id);

  const sender=message.sender || {};
  const fallbackUser=mine?privateCurrentUserProfile():(privateTarget||{});
  const user={
    id:String(message.senderId || sender.id || fallbackUser.id || ''),
    name:String(sender.name || fallbackUser.name || 'عضو'),
    username:String(sender.username || fallbackUser.username || ''),
    avatarUrl:String(sender.avatarUrl || sender.avatar_url || fallbackUser.avatarUrl || fallbackUser.avatar_url || '')
  };
  const stack = document.createElement('div');
  stack.className = 'private-message-stack';

  const time = document.createElement('div');
  time.className = 'private-message-time';
  time.textContent = timeOf(message.createdAt);

  const hasImage = Boolean(message.imageUrl) && !message.deleted;
  const hasFile = Boolean(message.fileUrl) && !message.deleted;
  const bubble = document.createElement('div');
  bubble.className = `private-message-bubble ${hasImage ? 'has-image' : ''} ${hasFile ? 'has-file' : ''} ${message.deleted ? 'private-message-deleted' : ''}`;

  if(message.deleted){
    bubble.textContent = 'تم حذف هذه الرسالة';
  }else if(hasFile){
    const link=document.createElement('a');
    link.className='private-message-file-card';
    link.href=message.fileUrl;
    link.target='_blank';
    link.rel='noopener';
    link.download=message.fileName || '';

    const icon=document.createElement('div');
    icon.className='message-file-icon';
    icon.innerHTML=`<span class="material-icons-round">${fileIcon(message.fileName,message.fileType)}</span>`;

    const info=document.createElement('div');
    info.className='message-file-info';
    const name=document.createElement('span');
    name.className='message-file-name';
    name.textContent=message.fileName || 'ملف';
    const meta=document.createElement('div');
    meta.className='message-file-meta';
    const type=document.createElement('span');
    type.className='message-file-type';
    type.textContent=fileTypeLabel(message.fileName,message.fileType);
    const size=document.createElement('span');
    size.className='message-file-size';
    size.textContent=formatFileSize(message.fileSize);
    meta.append(type,size);
    info.append(name,meta);
    link.append(icon,info);
    bubble.appendChild(link);

    const caption=String(message.text || '').trim();
    if(caption){
      const cap=document.createElement('div');
      cap.className='private-message-image-caption';
      cap.textContent=caption;
      bubble.appendChild(cap);
    }
  }else if(hasImage){
    const wrap=document.createElement('div');
    wrap.className='private-message-image-wrap';
    const image=document.createElement('img');
    image.className='private-message-image';
    image.src=message.imageUrl;
    image.alt='صورة مرسلة';
    image.loading='lazy';
    image.decoding='async';
    wrap.appendChild(image);
    const caption=String(message.text || '').trim();
    if(caption){
      const cap=document.createElement('div');
      cap.className='private-message-image-caption';
      cap.textContent=caption;
      wrap.appendChild(cap);
    }
    bubble.appendChild(wrap);
  }else{
    bubble.textContent=String(message.text || '');
  }

  stack.append(time,bubble);

  if(mine && !message.deleted){
    const actions=document.createElement('div');
    actions.className='private-message-actions';
    const del=document.createElement('button');
    del.type='button';
    del.className='private-delete';
    del.textContent='حذف';
    del.addEventListener('click',() => deletePrivateMessage(message.id,row));
    actions.appendChild(del);
    stack.appendChild(actions);
  }

  const avatar=createPrivateMessageAvatar(user);
  row.append(avatar,stack);
  return row;
}
function addPrivateRealtimeMessage(message){
  const target = $('#privateFeed');
  if(!target || !message?.id || !privateConversationId) return;
  if(target.querySelector(`[data-id="${CSS.escape(String(message.id))}"]`)) return;

  const empty = target.querySelector('.private-empty');
  if(empty) empty.remove();

  target.appendChild(renderPrivateMessage(message));
  target.scrollTop = target.scrollHeight;
}

function subscribeToPrivateMessages(){
  clearPrivateRealtime();
  if(!supabaseClient || !privateConversationId) return;

  const conversationId = String(privateConversationId);
  privateRealtimeChannel = supabaseClient
    .channel(`private-messages-${conversationId}`)
    .on('postgres_changes',{
      event:'INSERT',
      schema:'public',
      table:'private_messages',
      filter:`conversation_id=eq.${conversationId}`
    },async payload => {
      const row = payload?.new;
      if(!row?.id) return;

      try{
        const result = await fetchJson(
          `/api/community/private/messages/by-id/${encodeURIComponent(row.id)}`,
          {headers:await authHeaders()}
        );
        if(result?.message) addPrivateRealtimeMessage(result.message);
      }catch(_error){
        loadPrivateMessages().catch(()=>{});
      }
    })
    .subscribe();
}


// ================= Direct one-to-one private video calls =================
async function authorizePrivateVideoCall(action,conversationId=privateVideoCallConversationId||privateConversationId,callType=privateVideoCallType){
  if(!currentUser||!conversationId)throw new Error('افتح المحادثة الخاصة أولاً');
  return fetchJson('/api/community/private/video-call/authorize',{
    method:'POST',
    headers:{'Content-Type':'application/json',...(await authHeaders())},
    body:JSON.stringify({action,conversationId:String(conversationId),callType:callType==='voice'?'voice':'video'})
  });
}
function subscribeToPrivateVideoCalls(){
  return ensurePrivateVideoCallChannel(privateConversationId||privateVideoCallConversationId);
}
async function clearPrivateVideoCallChannel(){
  const channel=privateVideoCallChannel;
  privateVideoCallChannel=null;
  privateVideoCallReadyPromise=null;
  privateVideoCallChannelConversationId=null;
  if(channel&&supabaseClient){try{await supabaseClient.removeChannel(channel)}catch(_){}}
}
async function ensurePrivateVideoCallChannel(conversationId=privateVideoCallConversationId||privateConversationId){
  if(!currentUser||!supabaseClient)throw new Error('سجّل الدخول لاستقبال المكالمات الخاصة');
  const conversation=String(conversationId||'');
  if(!conversation)throw new Error('افتح المحادثة الخاصة أولاً لاستقبال المكالمات');
  if(privateVideoCallChannel&&privateVideoCallChannelConversationId===conversation)return privateVideoCallChannel;
  if(privateVideoCallReadyPromise&&privateVideoCallChannelConversationId===conversation)return privateVideoCallReadyPromise;
  if(privateVideoCallReadyPromise)await privateVideoCallReadyPromise.catch(()=>{});
  if(privateVideoCallChannel)await clearPrivateVideoCallChannel();

  try{await supabaseClient.realtime.setAuth()}catch(_){}
  const channel=supabaseClient.channel('private-video-call:'+conversation,{config:{private:true,broadcast:{ack:true}}});
  privateVideoCallChannel=channel;
  privateVideoCallChannelConversationId=conversation;
  channel.on('broadcast',{event:'private-video-signal'},({payload})=>handlePrivateVideoSignal(payload));

  let settled=false;
  let timer=null;
  const ready=new Promise((resolve,reject)=>{
    timer=setTimeout(()=>{
      if(!settled){settled=true;reject(new Error('انتهت مهلة الاتصال بقناة مكالمات هذه المحادثة'))}
    },10000);
    channel.subscribe((status,error)=>{
      if(settled)return;
      if(status==='SUBSCRIBED'){
        settled=true;clearTimeout(timer);resolve(channel);
      }else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){
        settled=true;clearTimeout(timer);
        reject(new Error(error?.message||'تعذر تفعيل قناة المكالمات الخاصة بهذه المحادثة'));
      }
    });
  });
  privateVideoCallReadyPromise=ready;
  try{return await ready}
  catch(error){
    if(privateVideoCallChannel===channel){
      privateVideoCallChannel=null;
      privateVideoCallChannelConversationId=null;
    }
    try{await supabaseClient.removeChannel(channel)}catch(_){}
    throw error;
  }finally{
    if(privateVideoCallReadyPromise===ready)privateVideoCallReadyPromise=null;
  }
}
async function sendPrivateVideoInboxSignal(to,conversationId,callId,type,extra={}){
  const target=String(to||''),conversation=String(conversationId||'');
  if(!target||!conversation||!currentUser)return false;
  if(target===String(currentUser.id))return false;
  const channel=await ensurePrivateVideoCallChannel(conversation);
  const result=await channel.send({
    type:'broadcast',event:'private-video-signal',
    payload:{type,conversationId:conversation,callId:String(callId||''),callType:privateVideoCallType,from:String(currentUser.id),to:target,...extra}
  });
  if(result==='error'||result==='timed out')throw new Error('تعذر إرسال إشارة المكالمة');
  return true;
}
async function sendPrivateVideoSignal(type,extra={}){
  return sendPrivateVideoInboxSignal(
    privateVideoCallPeer?.id,
    privateVideoCallConversationId,
    privateVideoCallId,
    type,
    extra
  );
}
function setPrivateVideoCallScreen(state,statusText=''){
  const screen=$('#privateVideoCallScreen');if(!screen)return;
  screen.classList.remove('hidden');screen.setAttribute('aria-hidden','false');screen.dataset.state=state;
  document.body.classList.add('private-video-call-open');
  const peer=privateVideoCallPeer||privateTarget||{};
  $('#privateVideoCallName').textContent=peer.name||'مكالمة خاصة';
  $('#privateVideoRemoteAvatar').innerHTML=privateAvatarMarkup(peer);
  const isVoice=privateVideoCallType==='voice';
  screen.classList.toggle('is-voice-call',isVoice);
  $('#privateVideoRemote').classList.toggle('hidden',isVoice);
  $('#privateVideoRemoteFallback').classList.toggle('is-voice-call-fallback',isVoice);
  $('#privateVideoCallPrivateLabel').textContent=isVoice?'مكالمة صوتية خاصة':'مكالمة فيديو خاصة';
  $('#privateVideoAccept').querySelector('.material-icons-round').textContent=isVoice?'call':'videocam';
  $('#privateVideoAccept').querySelector('b').textContent=isVoice?'قبول المكالمة':'قبول الفيديو';
  $('#privateVideoCameraToggle').classList.toggle('hidden',isVoice);
  $('#privateVideoFlipCamera').classList.toggle('hidden',isVoice);
  $('#privateVideoCallStatus').textContent=statusText||'جارٍ الاتصال...';
  $('#privateVideoCallDuration').textContent=statusText||'جارٍ الاتصال...';
  $('#privateVideoIncomingActions').classList.toggle('hidden',state!=='incoming');
  $('#privateVideoOutgoingActions').classList.toggle('hidden',state!=='outgoing');
  $('#privateVideoActiveActions').classList.toggle('hidden',!['connecting','connected'].includes(state));
  $('#privateVideoRemoteBadge').classList.add('hidden');
  updatePrivateVideoCallControls();
}
function updatePrivateVideoCallControls(){
  const mic=$('#privateVideoMicToggle'),camera=$('#privateVideoCameraToggle');
  if(mic){
    mic.classList.toggle('is-off',privateVideoCallMicMuted);
    mic.setAttribute('aria-pressed',String(privateVideoCallMicMuted));
    mic.setAttribute('aria-label',privateVideoCallMicMuted?'تشغيل الميكروفون':'كتم الميكروفون');
    mic.querySelector('.material-icons-round').textContent=privateVideoCallMicMuted?'mic_off':'mic';
    mic.querySelector('b').textContent=privateVideoCallMicMuted?'الميكروفون مكتوم':'الميكروفون';
  }
  if(camera){
    camera.classList.toggle('is-off',privateVideoCallCameraOff);
    camera.setAttribute('aria-pressed',String(privateVideoCallCameraOff));
    camera.setAttribute('aria-label',privateVideoCallCameraOff?'تشغيل الكاميرا':'إيقاف الكاميرا');
    camera.querySelector('.material-icons-round').textContent=privateVideoCallCameraOff?'videocam_off':'videocam';
    camera.querySelector('b').textContent=privateVideoCallCameraOff?'الكاميرا متوقفة':'الكاميرا';
  }
}
function waitPrivateVideoIceGathering(pc,maximumWait=6500){
  if(pc.iceGatheringState==='complete')return Promise.resolve();
  return new Promise(resolve=>{
    let finished=false,timer=null;
    const done=()=>{
      if(finished||pc.iceGatheringState!=='complete')return;
      finished=true;pc.removeEventListener?.('icegatheringstatechange',done);clearTimeout(timer);resolve();
    };
    timer=setTimeout(()=>{
      if(finished)return;
      finished=true;pc.removeEventListener?.('icegatheringstatechange',done);resolve();
    },maximumWait);
    pc.addEventListener?.('icegatheringstatechange',done);done();
  });
}
function startPrivateVideoCallClock(){
  clearInterval(privateVideoCallDurationTimer);privateVideoCallStartedAt=Date.now();
  privateVideoCallDurationTimer=setInterval(()=>{
    const seconds=Math.max(0,Math.floor((Date.now()-privateVideoCallStartedAt)/1000));
    const value=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
    $('#privateVideoCallDuration').textContent=value;$('#privateVideoCallStatus').textContent='مكالمة جارية';
  },1000);
}
function createPrivateVideoPeer(){
  if(!privateVideoCallLocalStream)throw new Error('الكاميرا والميكروفون غير جاهزين');
  if(privateVideoCallPeerConnection){try{privateVideoCallPeerConnection.close()}catch(_){}}
  const pc=new RTCPeerConnection({iceServers:[
    {urls:'stun:stun.l.google.com:19302'},
    {urls:'stun:stun1.l.google.com:19302'}
  ]});
  privateVideoCallLocalStream.getTracks().forEach(track=>pc.addTrack(track,privateVideoCallLocalStream));
  pc.ontrack=event=>{
    const stream=event.streams?.[0]||new MediaStream([event.track]);
    if(privateVideoCallType==='voice'){
      const audio=$('#privateVideoRemoteAudio');
      audio.srcObject=stream;
      audio.play().catch(()=>{});
      $('#privateVideoRemoteFallback').classList.remove('is-hidden');
      return;
    }
    const remote=$('#privateVideoRemote');remote.srcObject=stream;remote.classList.add('is-playing');
    remote.onloadedmetadata=()=>remote.play().catch(()=>{});remote.play().catch(()=>{});
    if(stream.getVideoTracks().length)$('#privateVideoRemoteFallback').classList.add('is-hidden');
  };
  pc.onconnectionstatechange=()=>{
    if(pc.connectionState==='connected'){
      if(privateVideoCallState!=='connected'){
        privateVideoCallState='connected';setPrivateVideoCallScreen('connected','مكالمة جارية');startPrivateVideoCallClock();
      }
    }else if(pc.connectionState==='failed'){
      $('#privateVideoCallStatus').textContent='تعذر إنشاء اتصال مباشر';
      setTimeout(()=>{
        if(privateVideoCallPeerConnection===pc&&pc.connectionState==='failed'){
          endPrivateVideoCall(false).catch(()=>{});showToast('تعذر الاتصال. تحقق من الشبكة وحاول مرة أخرى');
        }
      },900);
    }
  };
  privateVideoCallPeerConnection=pc;return pc;
}
function resetPrivateVideoCall(){
  clearTimeout(privateVideoCallTimeout);privateVideoCallTimeout=null;
  clearInterval(privateVideoCallDurationTimer);privateVideoCallDurationTimer=null;
  if(privateVideoCallPeerConnection){
    try{privateVideoCallPeerConnection.ontrack=null;privateVideoCallPeerConnection.onconnectionstatechange=null;privateVideoCallPeerConnection.close()}catch(_){}
  }
  privateVideoCallPeerConnection=null;
  if(privateVideoCallLocalStream)privateVideoCallLocalStream.getTracks().forEach(track=>{try{track.stop()}catch(_){}});
  privateVideoCallLocalStream=null;
  const local=$('#privateVideoLocal'),remote=$('#privateVideoRemote'),remoteAudio=$('#privateVideoRemoteAudio');
  if(local){local.srcObject=null;local.classList.remove('is-rear-camera')}
  if(remote){remote.srcObject=null;remote.classList.remove('is-playing');remote.classList.remove('hidden')}
  if(remoteAudio){remoteAudio.pause?.();remoteAudio.srcObject=null}
  $('#privateVideoLocalWrap')?.classList.add('hidden');
  $('#privateVideoRemoteFallback')?.classList.remove('is-hidden');
  $('#privateVideoRemoteBadge')?.classList.add('hidden');
  const screen=$('#privateVideoCallScreen');screen?.classList.add('hidden');screen?.setAttribute('aria-hidden','true');
  document.body.classList.remove('private-video-call-open');
  privateVideoCallState='idle';privateVideoCallId=null;privateVideoCallPeer=null;privateVideoCallPendingOffer=null;
  privateVideoCallStartedAt=0;privateVideoCallMicMuted=false;privateVideoCallCameraOff=false;privateVideoCallFacingMode='user';privateVideoCallType='video';
  $('#privateVideoRemote').classList.remove('hidden');
  $('#privateVideoCameraToggle').classList.remove('hidden');
  $('#privateVideoFlipCamera').classList.remove('hidden');
}
async function endPrivateVideoCall(sendSignal=true){
  if(privateVideoCallState==='idle')return;
  if(sendSignal){try{await sendPrivateVideoSignal('end')}catch(_){}}
  resetPrivateVideoCall();
}
async function handlePrivateVideoSignal(payload){
  if(!payload||!currentUser)return;
  const conversationId=String(payload.conversationId||'');
  if(!conversationId||String(payload.to||'')!==String(currentUser.id))return;
  const from=String(payload.from||'');if(!from||from===String(currentUser.id))return;

  if(payload.type==='offer'){
    if(privateVideoCallState!=='idle' || videoJoined || voiceJoined){
      sendPrivateVideoInboxSignal(from,conversationId,payload.callId,'busy').catch(()=>{});
      return;
    }
    privateVideoCallConversationId=conversationId;
    privateVideoCallType=payload.callType==='voice'?'voice':'video';
    privateVideoCallId=String(payload.callId||'');
    privateVideoCallPendingOffer=payload.description||null;
    if(!privateVideoCallId||!privateVideoCallPendingOffer)return;
    privateVideoCallPeer={id:from,name:'عضو',avatarUrl:''};
    privateVideoCallState='incoming';
    setPrivateVideoCallScreen('incoming',privateVideoCallType==='voice'?'مكالمة صوتية واردة...':'مكالمة فيديو واردة...');
    try{
      const result=await fetchJson('/api/community/private/conversations?id='+encodeURIComponent(conversationId),{headers:await authHeaders()});
      const conversation=result?.conversations?.[0];
      if(!conversation?.otherUser||String(conversation.otherUser.id)!==from){
        await endPrivateVideoCall(false);return;
      }
      privateVideoCallPeer=conversation.otherUser;
      setPrivateVideoCallScreen('incoming',privateVideoCallType==='voice'?'مكالمة صوتية واردة...':'مكالمة فيديو واردة...');
    }catch(_){
      await endPrivateVideoCall(false);return;
    }
    clearTimeout(privateVideoCallTimeout);
    privateVideoCallTimeout=setTimeout(()=>{
      if(privateVideoCallState==='incoming'){
        sendPrivateVideoSignal('decline').catch(()=>{});
        resetPrivateVideoCall();
      }
    },45000);
    return;
  }

  if(!privateVideoCallId||
     conversationId!==String(privateVideoCallConversationId||'')||
     from!==String(privateVideoCallPeer?.id||'')||
     String(payload.callId||'')!==String(privateVideoCallId))return;

  if(payload.type==='answer'&&privateVideoCallState==='outgoing'&&privateVideoCallPeerConnection){
    try{
      await privateVideoCallPeerConnection.setRemoteDescription(new RTCSessionDescription(payload.description));
      privateVideoCallState='connecting';setPrivateVideoCallScreen('connecting',privateVideoCallType==='voice'?'تم قبول المكالمة الصوتية، جارٍ التوصيل...':'تم قبول المكالمة، جارٍ توصيل الفيديو...');
    }catch(_){await endPrivateVideoCall(false);showToast('تعذر إكمال اتصال الفيديو')}
    return;
  }
  if(payload.type==='decline'||payload.type==='busy'){
    if(privateVideoCallState==='outgoing'){
      await endPrivateVideoCall(false);
      showToast(payload.type==='busy'?'العضو يجري مكالمة أخرى':'لم يتم قبول المكالمة');
    }
    return;
  }
  if(payload.type==='cancel'||payload.type==='end'){
    await endPrivateVideoCall(false);
    if(payload.type==='end')showToast(privateVideoCallType==='voice'?'انتهت المكالمة الصوتية':'انتهت مكالمة الفيديو');
    return;
  }
  if(payload.type==='media-state'){
    const badge=$('#privateVideoRemoteBadge'),notes=[];
    if(payload.cameraOff)notes.push('كاميرا الطرف الآخر متوقفة');
    if(payload.micMuted)notes.push('ميكروفون الطرف الآخر مكتوم');
    if(notes.length){badge.textContent=notes.join(' · ');badge.classList.remove('hidden')}
    else badge.classList.add('hidden');
  }
}
async function startPrivateCall(callType){
  const requestedType=callType==='voice'?'voice':'video';
  if(!currentUser){showToast('سجّل الدخول أولاً لإجراء المكالمة');return}
  if(!privateTarget||!privateConversationId){showToast('افتح محادثة العضو أولاً');return}
  if(privateVideoCallState!=='idle'){showToast('هناك مكالمة خاصة نشطة بالفعل');return}
  if(videoJoined||voiceJoined){showToast('غادر المكالمة الجماعية أولاً');return}
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){showToast('افتح الموقع عبر HTTPS ومتصفح يدعم المكالمات');return}
  const peer={...privateTarget,id:String(privateTarget.id)};
  try{
    privateVideoCallType=requestedType;
    await authorizePrivateVideoCall('invite',privateConversationId,requestedType);
    privateVideoCallLocalStream=await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
      video:requestedType==='video'?{facingMode:{ideal:'user'},width:{ideal:720},height:{ideal:1280}}:false
    });
    privateVideoCallPeer=peer;privateVideoCallConversationId=String(privateConversationId);
    privateVideoCallId=crypto.randomUUID();privateVideoCallState='outgoing';
    privateVideoCallMicMuted=false;privateVideoCallCameraOff=false;privateVideoCallFacingMode='user';
    await ensurePrivateVideoCallChannel();
    if(requestedType==='video'){
      $('#privateVideoLocal').srcObject=privateVideoCallLocalStream;
      $('#privateVideoLocalWrap').classList.remove('hidden');
    }else{
      $('#privateVideoLocalWrap').classList.add('hidden');
    }
    setPrivateVideoCallScreen('outgoing',requestedType==='voice'?'جارٍ الاتصال صوتياً...':'جارٍ الاتصال بالفيديو...');
    const pc=createPrivateVideoPeer(),offer=await pc.createOffer();
    await pc.setLocalDescription(offer);await waitPrivateVideoIceGathering(pc);
    await sendPrivateVideoSignal('offer',{callType:requestedType,description:pc.localDescription?.toJSON?.()||pc.localDescription});
    clearTimeout(privateVideoCallTimeout);
    privateVideoCallTimeout=setTimeout(()=>{
      if(privateVideoCallState==='outgoing'){
        sendPrivateVideoSignal('cancel').catch(()=>{});endPrivateVideoCall(false).catch(()=>{});showToast('لم يجب الطرف الآخر على المكالمة');
      }
    },45000);
  }catch(error){await endPrivateVideoCall(false);showToast(error.message||'تعذر بدء المكالمة الخاصة')}
}
async function startPrivateVideoCall(){return startPrivateCall('video')}
async function startPrivateVoiceCall(){return startPrivateCall('voice')}
async function acceptPrivateVideoCall(){
  if(privateVideoCallState!=='incoming'||!privateVideoCallPendingOffer)return;
  try{
    await authorizePrivateVideoCall('accept',privateVideoCallConversationId,privateVideoCallType);
    privateVideoCallLocalStream=await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
      video:privateVideoCallType==='video'?{facingMode:{ideal:'user'},width:{ideal:720},height:{ideal:1280}}:false
    });
    privateVideoCallMicMuted=false;privateVideoCallCameraOff=false;privateVideoCallFacingMode='user';
    if(privateVideoCallType==='video'){
      $('#privateVideoLocal').srcObject=privateVideoCallLocalStream;
      $('#privateVideoLocalWrap').classList.remove('hidden');
    }else{
      $('#privateVideoLocalWrap').classList.add('hidden');
    }
    updatePrivateVideoCallControls();
    const pc=createPrivateVideoPeer();
    await pc.setRemoteDescription(new RTCSessionDescription(privateVideoCallPendingOffer));
    const answer=await pc.createAnswer();await pc.setLocalDescription(answer);await waitPrivateVideoIceGathering(pc);
    privateVideoCallState='connecting';
    setPrivateVideoCallScreen('connecting',privateVideoCallType==='voice'?'تم قبول المكالمة الصوتية، جارٍ التوصيل...':'تم قبول المكالمة، جارٍ توصيل الفيديو...');
    await sendPrivateVideoSignal('answer',{description:pc.localDescription?.toJSON?.()||pc.localDescription});
    clearTimeout(privateVideoCallTimeout);privateVideoCallTimeout=null;
  }catch(error){await endPrivateVideoCall(true);showToast(error.message||'تعذر قبول المكالمة')}
}
async function declinePrivateVideoCall(){
  if(privateVideoCallState!=='incoming')return;
  try{await sendPrivateVideoSignal('decline')}catch(_){}
  resetPrivateVideoCall();
}
async function togglePrivateVideoMic(){
  if(!privateVideoCallLocalStream)return;
  privateVideoCallMicMuted=!privateVideoCallMicMuted;
  privateVideoCallLocalStream.getAudioTracks().forEach(track=>track.enabled=!privateVideoCallMicMuted);
  updatePrivateVideoCallControls();
  sendPrivateVideoSignal('media-state',{micMuted:privateVideoCallMicMuted,cameraOff:privateVideoCallCameraOff}).catch(()=>{});
}
async function togglePrivateVideoCamera(){
  if(!privateVideoCallLocalStream)return;
  privateVideoCallCameraOff=!privateVideoCallCameraOff;
  privateVideoCallLocalStream.getVideoTracks().forEach(track=>track.enabled=!privateVideoCallCameraOff);
  updatePrivateVideoCallControls();
  sendPrivateVideoSignal('media-state',{micMuted:privateVideoCallMicMuted,cameraOff:privateVideoCallCameraOff}).catch(()=>{});
}
async function flipPrivateVideoCamera(){
  if(!privateVideoCallLocalStream||!privateVideoCallPeerConnection)return;
  const nextFacing=privateVideoCallFacingMode==='user'?'environment':'user';
  try{
    const replacementStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:nextFacing}},audio:false});
    const replacementTrack=replacementStream.getVideoTracks()[0];
    if(!replacementTrack)throw new Error('تعذر تبديل الكاميرا');
    const sender=privateVideoCallPeerConnection.getSenders().find(item=>item.track?.kind==='video');
    if(sender)await sender.replaceTrack(replacementTrack);
    privateVideoCallLocalStream.getVideoTracks().forEach(track=>{privateVideoCallLocalStream.removeTrack(track);track.stop()});
    privateVideoCallLocalStream.addTrack(replacementTrack);privateVideoCallFacingMode=nextFacing;
    $('#privateVideoLocal').srcObject=privateVideoCallLocalStream;
    $('#privateVideoLocal').classList.toggle('is-rear-camera',nextFacing==='environment');
  }catch(error){showToast(error.message||'تعذر تبديل الكاميرا')}
}

async function sendPrivateMessage(){
  const messageInput = $('#privateMessage');
  const sendButton = $('#privateSend');
  const content = messageInput.value.trim();

  if((!content && !pendingPrivateImageData && !pendingPrivateFileData) || !privateConversationId || !currentUser || sendButton.disabled) return;
  sendButton.disabled = true;

  try{
    const result = await fetchJson(
      `/api/community/private/messages/${encodeURIComponent(privateConversationId)}`,
      {
        method:'POST',
        headers:{
          'Content-Type':'application/json',
          ...(await authHeaders())
        },
        body:JSON.stringify({
          content,
          imageData: pendingPrivateImageData || null,
          fileData: pendingPrivateFileData || null
        })
      }
    );

    if(result?.message) addPrivateRealtimeMessage(result.message);
    messageInput.value = '';
    clearPendingPrivateImage();
    messageInput.focus();
    loadPrivateConversations().catch(()=>{});
  }catch(error){
    showToast(error.message);
  }finally{
    sendButton.disabled = false;
  }
}
async function deletePrivateMessage(id,element){
  if(privateChatSettings.confirmDelete && !window.confirm('حذف هذه الرسالة؟')) return;

  try{
    const result = await fetchJson(
      `/api/community/private/messages/${encodeURIComponent(id)}`,
      {method:'DELETE',headers:await authHeaders()}
    );
    if(result.success){
      element.remove();
      showToast('تم حذف الرسالة');
    }
  }catch(error){
    showToast(error.message);
  }
}

async function loadPrivateConversations(){
  if(!currentUser) return;

  try{
    const result = await fetchJson(
      '/api/community/private/conversations?limit=50',
      {headers:await authHeaders()}
    );
    privateConversationsCache = Array.isArray(result.conversations)
      ? result.conversations
      : [];
    renderPrivateConversations();
    renderOnlineMembers();
  }catch(error){
    showToast(error.message);
  }
}


let openedProfilePrivateConversationId="";
async function openPrivateConversationFromUrl(){
  const params=new URLSearchParams(window.location.search);
  const conversationId=String(params.get("privateConversation")||"").trim();
  if(!conversationId||!currentUser||openedProfilePrivateConversationId===conversationId)return false;
  openedProfilePrivateConversationId=conversationId;
  try{
    const result=await fetchJson(`/api/community/private/conversations?id=${encodeURIComponent(conversationId)}`,{headers:await authHeaders()});
    const conversation=(result.conversations||[]).find(item=>String(item.id)===conversationId);
    if(!conversation)throw new Error("تعذر العثور على المحادثة المطلوبة");
    const url=new URL(window.location.href);
    url.searchParams.delete("privateConversation");
    window.history.replaceState({}, "", url.pathname+url.search+url.hash);
    await openPrivateChat(conversation.otherUser,conversation.id);
    return true;
  }catch(error){
    openedProfilePrivateConversationId="";
    showToast(error.message||"تعذر فتح المحادثة");
    return false;
  }
}

function showPrivateInbox(){
  $('#allMembers').classList.add('hidden');
  $('#privateConversations').classList.remove('hidden');
  loadPrivateConversations();
}

function showAllMembers(){
  $('#privateConversations').classList.add('hidden');
  $('#allMembers').classList.remove('hidden');
  renderAllMembers();
}


function sharedFileDataFromMessage(message){
  if(!message || message.deleted) return null;

  const fileUrl = String(message.fileUrl || '').trim();
  const imageUrl = String(message.imageUrl || '').trim();

  if(fileUrl){
    return {
      id:String(message.id || ''),
      url:fileUrl,
      name:String(message.fileName || 'ملف مشترك').trim() || 'ملف مشترك',
      type:String(message.fileType || '').trim(),
      size:Number(message.fileSize || 0),
      sender:String(message.user?.name || 'عضو').trim() || 'عضو',
      createdAt:message.createdAt || '',
      icon:fileIcon(message.fileName,message.fileType),
      label:fileTypeLabel(message.fileName,message.fileType)
    };
  }

  if(imageUrl){
    return {
      id:String(message.id || ''),
      url:imageUrl,
      name:'صورة مشتركة',
      type:'image/*',
      size:0,
      sender:String(message.user?.name || 'عضو').trim() || 'عضو',
      createdAt:message.createdAt || '',
      icon:'image',
      label:'IMAGE'
    };
  }

  return null;
}

function renderSharedFiles(){
  const target = $('#sharedFilesList');
  if(!target) return;

  const files = communityMessagesCache
    .map(sharedFileDataFromMessage)
    .filter(Boolean)
    .reverse();

  target.innerHTML = '';

  if(!files.length){
    target.innerHTML = `
      <div class="shared-files-empty">
        <div class="shared-files-empty-icon">
          <span class="material-icons-round">folder_off</span>
        </div>
        <h3>لا توجد ملفات مشتركة بعد</h3>
        <p>عند إرسال صورة أو ملف من زر + داخل المجتمع سيظهر هنا تلقائيًا.</p>
      </div>
    `;
    return;
  }

  const fragment = document.createDocumentFragment();

  files.forEach(file => {
    const card = document.createElement('article');
    card.className = 'shared-file-item';
    card.dataset.fileId = file.id;

    const icon = document.createElement('div');
    icon.className = 'shared-file-icon';
    icon.innerHTML = `<span class="material-icons-round">${file.icon}</span>`;

    const info = document.createElement('div');
    info.className = 'shared-file-info';

    const name = document.createElement('a');
    name.className = 'shared-file-name';
    name.href = file.url;
    name.target = '_blank';
    name.rel = 'noopener noreferrer';
    name.download = file.name;
    name.textContent = file.name;
    name.title = file.name;

    const meta = document.createElement('div');
    meta.className = 'shared-file-meta';

    const type = document.createElement('span');
    type.className = 'shared-file-type';
    type.textContent = file.label;
    meta.append(type);

    if(file.size > 0){
      const size = document.createElement('span');
      size.className = 'shared-file-size';
      size.textContent = formatFileSize(file.size);
      meta.append(size);
    }

    const sender = document.createElement('span');
    sender.className = 'shared-file-sender';
    sender.textContent = file.sender;

    const time = document.createElement('time');
    time.className = 'shared-file-time';
    time.textContent = timeOf(file.createdAt);

    meta.append(sender,time);
    info.append(name,meta);

    const download = document.createElement('a');
    download.className = 'shared-file-download';
    download.href = file.url;
    download.target = '_blank';
    download.rel = 'noopener noreferrer';
    download.download = file.name;
    download.setAttribute('aria-label',`تنزيل ${file.name}`);
    download.title = 'تنزيل الملف';
    download.innerHTML = '<span class="material-icons-round">download</span>';

    card.append(icon,info,download);
    fragment.appendChild(card);
  });

  target.appendChild(fragment);
}

// ================= Member-created community forums =================
let communityRoomsCache = [];
let communityRoomMemberships = new Map();
let activeCommunityRoom = null;
let activeCommunityRoomRole = 'member';
let activeCommunityRoomMembers = [];
let roomMessagesChannel = null;
let roomMembersChannel = null;
let processingRoomInvite = false;
const FORUM_CATEGORIES=[
 ['featured','المميزة','star'],['wallpapers','خلفيات','wallpaper'],['games','ألعاب','sports_esports'],
 ['animals','حيوانات','pets'],['tech','تقنية','devices'],['anime','أنمي','animation'],
 ['movies','أفلام ومسلسلات','movie'],['music','موسيقى','music_note'],['sports','رياضة','sports'],
 ['football','كرة القدم','sports_soccer'],['cars','سيارات','directions_car'],['nature','طبيعة','park'],
 ['travel','سفر','flight'],['food','طبخ وأكل','restaurant'],['education','تعليم','school'],
 ['science','علوم','science'],['art','فن وتصميم','palette'],['photography','تصوير','photo_camera'],
 ['fashion','موضة','checkroom'],['health','صحة ولياقة','fitness_center'],['business','أعمال','business_center'],
 ['religion','دين','mosque'],['history','تاريخ','history_edu'],['books','كتب','menu_book'],
 ['comedy','ضحك','sentiment_very_satisfied'],['other','أخرى','category']];
const forumCategoryLabel=id=>(FORUM_CATEGORIES.find(c=>c[0]===id)||[])[1]||'عام';
let activeForumCategory='featured';
let communityRoomStats=new Map();
let forumPresenceChannel=null;
let forumOnlineByRoom=new Map();
let forumOnlineUsersByRoom=new Map();
let forumPresenceTimer=null;
let roomCreateCategory='wallpapers',roomCreateImage='assets/profile-covers/cover-01.svg';
let roomSettingsCategory='wallpapers',roomSettingsImage='';
function forumDefaultImage(room){
  const seed=[...String(room?.id||room?.name||'x')].reduce((a,c)=>a+c.charCodeAt(0),0);
  return `assets/profile-covers/cover-${String(seed%30+1).padStart(2,'0')}.svg`;
}
function renderForumCategoryBar(){
  const bar=$('#forumCategoryBar');if(!bar)return;bar.replaceChildren();
  FORUM_CATEGORIES.forEach(([id,label])=>{
    const b=document.createElement('button');b.type='button';b.className='forum-category-tab'+(id===activeForumCategory?' active':'');
    b.textContent=label;b.setAttribute('aria-pressed',String(id===activeForumCategory));
    b.addEventListener('click',()=>{activeForumCategory=id;renderForumCategoryBar();renderCommunityRooms();});
    bar.appendChild(b);
  });
}
function renderForumCategoryPicker(targetId,selected,onPick){
  const box=document.getElementById(targetId);if(!box)return;box.replaceChildren();
  FORUM_CATEGORIES.slice(1).forEach(([id,label,icon])=>{
    const b=document.createElement('button');b.type='button';b.className='forum-category-chip'+(id===selected?' active':'');
    b.setAttribute('role','radio');b.setAttribute('aria-checked',String(id===selected));
    b.innerHTML=`<span class="material-icons-round">${icon}</span>${label}`;
    b.addEventListener('click',()=>onPick(id));box.appendChild(b);
  });
}
function renderForumImagePicker(targetId,selected,onPick){
  const box=document.getElementById(targetId);if(!box)return;box.replaceChildren();
  for(let i=1;i<=12;i++){
    const src=`assets/profile-covers/cover-${String(i).padStart(2,'0')}.svg`;
    const b=document.createElement('button');b.type='button';b.className='forum-image-choice'+(src===selected?' active':'');
    b.setAttribute('aria-label',`صورة منتدى ${i}`);
    const img=document.createElement('img');img.src=src;img.alt='';img.loading='lazy';b.appendChild(img);
    b.addEventListener('click',()=>onPick(src));box.appendChild(b);
  }
  if(selected&&selected.startsWith('data:image/')){
    const b=document.createElement('button');b.type='button';b.className='forum-image-choice active';
    const img=document.createElement('img');img.src=selected;img.alt='';b.appendChild(img);box.prepend(b);
  }
}
async function forumImageFileToDataUrl(file){
  const dataUrl=await prepareImageForChat(file);
  if(dataUrl.length>450000) throw new Error('الصورة كبيرة؛ اختر صورة أصغر');
  return dataUrl;
}
function trackForumPresence(){
  if(!forumPresenceChannel||!currentUser)return Promise.resolve();
  return forumPresenceChannel.track({user_id:String(currentUser.id),active_room_id:activeCommunityRoom?String(activeCommunityRoom.id):null,at:Date.now()}).catch(()=>{});
}
function forumOnlineUserIds(roomId){
  return forumOnlineUsersByRoom.get(String(roomId||activeCommunityRoom?.id||''))||new Set();
}
function forumLastSeenLabel(member){
  if(forumOnlineUserIds().has(String(member.user_id)))return 'متصل';
  const seen=member.last_seen_at?new Date(member.last_seen_at).getTime():0;
  if(!seen||Number.isNaN(seen))return 'غير متصل';
  const mins=Math.max(0,Math.floor((Date.now()-seen)/60000));
  if(mins<1)return 'كان متصلاً منذ لحظات';
  if(mins<60)return `كان متصلاً منذ ${mins} دقيقة`;
  const hours=Math.floor(mins/60);
  if(hours<24)return `كان متصلاً منذ ${hours} ساعة`;
  const days=Math.floor(hours/24);
  return `كان متصلاً منذ ${days} يوم`;
}
function renderForumPresenceList(){
  const target=$('#forumPresenceList');if(!target)return;
  const online=forumOnlineUserIds();
  const members=[...activeCommunityRoomMembers].sort((a,b)=>{
    const ao=online.has(String(a.user_id))?0:1,bo=online.has(String(b.user_id))?0:1;
    if(ao!==bo)return ao-bo;
    return String(b.last_seen_at||'').localeCompare(String(a.last_seen_at||''));
  });
  target.replaceChildren();
  if(!members.length){target.innerHTML='<div class="forum-empty-state">لا يوجد أعضاء بعد.</div>';return;}
  members.forEach(member=>{
    const isOnline=online.has(String(member.user_id));
    const row=document.createElement('div');row.className='forum-presence-row';
    const avatar=document.createElement('div');avatar.className='forum-member-avatar';
    const url=safeAvatarUrl(member.avatar_url);
    if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';avatar.appendChild(img);}else avatar.textContent=initials(member.display_name);
    const dot=document.createElement('i');dot.className='forum-presence-dot'+(isOnline?' is-online':'');avatar.appendChild(dot);
    const copy=document.createElement('div');copy.className='forum-member-copy';
    const name=document.createElement('b');name.textContent=member.display_name||'عضو';
    const status=document.createElement('small');status.className=isOnline?'forum-presence-online':'';
    status.textContent=forumLastSeenLabel(member);
    copy.append(name,status);row.append(avatar,copy);target.appendChild(row);
  });
  const sub=$('#forumMembersSubtitle');
  if(sub)sub.textContent=`${online.size} متصل الآن · ${members.length} عضو`;
}
async function touchForumPresence(){
  if(!activeCommunityRoom||!supabaseClient)return;
  try{await forumRpc('touch_community_room_presence',{p_room_id:activeCommunityRoom.id});}catch(_e){}
}
function startForumPresenceHeartbeat(){
  stopForumPresenceHeartbeat();
  trackForumPresence();touchForumPresence();
  forumPresenceTimer=setInterval(()=>{trackForumPresence();touchForumPresence();},30000);
}
function stopForumPresenceHeartbeat(){
  if(forumPresenceTimer){clearInterval(forumPresenceTimer);forumPresenceTimer=null;}
}
function ensureForumPresence(){
  if(forumPresenceChannel||!supabaseClient||!currentUser)return;
  forumPresenceChannel=supabaseClient.channel('community-forums-presence',{config:{presence:{key:String(currentUser.id)}}});
  const sync=()=>{
    const state=forumPresenceChannel.presenceState()||{};const users=new Map();
    Object.values(state).flat().forEach(p=>{
      if(!p.active_room_id||!p.user_id)return;
      const roomId=String(p.active_room_id);
      if(!users.has(roomId))users.set(roomId,new Set());
      users.get(roomId).add(String(p.user_id));
    });
    forumOnlineUsersByRoom=users;
    forumOnlineByRoom=new Map([...users].map(([id,set])=>[id,set.size]));
    renderCommunityRooms();renderForumPresenceList();renderCommunityRoomMembers();
  };
  forumPresenceChannel.on('presence',{event:'sync'},sync).subscribe(async status=>{
    if(status==='SUBSCRIBED') await trackForumPresence();
  });
}
function renderCommunityRooms(){
  const target=$('#roomList');if(!target)return;
  const rooms=activeForumCategory==='featured'?communityRoomsCache:communityRoomsCache.filter(r=>(r.category||'other')===activeForumCategory);
  target.replaceChildren();
  if(!rooms.length){
    target.innerHTML='<div class="forum-empty-state forum-empty-large"><span class="material-icons-round">forum</span><b>لا توجد منتديات في هذا التخصص بعد</b><p>كن أول من ينشئ منتدى هنا.</p></div>';
  }else rooms.forEach(room=>target.appendChild(renderCommunityRoomCard(room)));
  const count=$('#roomListSubtitle');if(count)count.textContent=`${rooms.length} منتدى في ${forumCategoryLabel(activeForumCategory)}`;
}

function forumIsOwner(){ return activeCommunityRoomRole === 'owner'; }
function forumCanManage(){ return ['owner','admin'].includes(activeCommunityRoomRole); }
function forumRoleLabel(role){
  return ({owner:'مالك المنتدى',admin:'مشرف إداري',moderator:'مشرف',member:'عضو'})[role] || 'عضو';
}
function forumDate(value){
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ar-MA',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
}
function forumModalOpen(id){
  const modal = document.getElementById(id);
  if(!modal) return;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');
  document.body.classList.add('forum-modal-open');
  requestAnimationFrame(()=>modal.classList.add('is-open'));
}
function forumModalClose(id){
  const modal = document.getElementById(id);
  if(!modal) return;
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden','true');
  setTimeout(()=>{
    if(!modal.classList.contains('is-open')) modal.classList.add('hidden');
    if(!document.querySelector('.forum-modal.is-open')) document.body.classList.remove('forum-modal-open');
  },180);
}
function forumAuthRequired(){
  if(!currentUser){showToast('سجّل الدخول أولًا لإنشاء المنتديات أو الانضمام إليها');return false;}
  if(communityModeration && communityModeration.canRead===false){showToast('تم تقييد وصولك إلى المجتمع من قبل الإدارة');return false;}
  return true;
}
async function forumRpc(name,args){
  if(!supabaseClient) throw new Error('اتصال المجتمع غير جاهز');
  const {data,error}=await supabaseClient.rpc(name,args);
  if(error) throw new Error(error.message || 'تعذر تنفيذ العملية');
  return data;
}
async function forumCopyText(value){
  const text=String(value||'').trim();
  if(!text) return false;
  try{
    if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else{
      const field=document.createElement('textarea');
      field.value=text;field.style.position='fixed';field.style.opacity='0';
      document.body.appendChild(field);field.select();
      const ok=document.execCommand('copy');field.remove();
      if(!ok) throw new Error('copy failed');
    }
    showToast('تم نسخ رابط الدعوة');
    return true;
  }catch(_error){
    showToast('تعذر النسخ تلقائيًا؛ حاول مرة أخرى');
    return false;
  }
}
function forumInviteUrl(code){
  const url=new URL(window.location.href);
  url.search='';url.hash='';url.searchParams.set('roomInvite',String(code));
  return url.toString();
}
function clearRoomMessagesRealtime(){
  if(roomMessagesChannel && supabaseClient) supabaseClient.removeChannel(roomMessagesChannel);
  if(roomMembersChannel && supabaseClient) supabaseClient.removeChannel(roomMembersChannel);
  roomMessagesChannel=null;roomMembersChannel=null;
}
function renderCommunityRoomCard(room){
  const card=document.createElement('article');card.className='forum-room-card';
  const thumb=document.createElement('div');thumb.className='forum-room-thumb';
  const img=document.createElement('img');img.src=room.image_url||forumDefaultImage(room);img.alt='';img.loading='lazy';img.decoding='async';
  img.addEventListener('error',()=>{img.src=forumDefaultImage(room);},{once:true});
  thumb.appendChild(img);
  const body=document.createElement('div');body.className='forum-room-card-body';
  const top=document.createElement('div');top.className='forum-room-card-top';
  const title=document.createElement('h3');
  if(room.is_verified){
    const verified=document.createElement('span');verified.className='material-icons-round forum-verified';verified.textContent='verified';verified.title='منتدى موثق';
    title.appendChild(verified);
  }
  title.appendChild(document.createTextNode(room.name||'منتدى بدون اسم'));
  const privacy=document.createElement('span');privacy.className=`forum-privacy-badge ${room.is_private?'is-private':'is-public'}`;
  privacy.textContent=room.is_private?'خاص':forumCategoryLabel(room.category||'other');
  top.append(title,privacy);
  const description=document.createElement('p');description.textContent=room.description||'لا يوجد وصف لهذا المنتدى بعد.';
  const stats=document.createElement('div');stats.className='forum-room-stats';
  const online=forumOnlineByRoom.get(String(room.id))||0;
  const members=communityRoomStats.get(String(room.id))||0;
  stats.innerHTML=`<span><i class="forum-online-dot"></i>${online} متصل</span><span><i class="forum-member-dot"></i>${members} عضو</span>`;
  const mine=String(room.owner_id)===String(currentUser?.id||'');
  const membership=communityRoomMemberships.get(String(room.id));
  if(mine||membership){const role=document.createElement('span');role.textContent=mine?'أنت المالك':forumRoleLabel(membership.role);stats.appendChild(role);}
  const action=document.createElement('div');action.className='forum-room-card-action';
  const button=document.createElement('button');button.type='button';
  if(membership?.status==='active'){
    button.className='forum-primary-button';button.innerHTML='<span>فتح المنتدى</span><span class="material-icons-round">arrow_back</span>';
    button.addEventListener('click',()=>openCommunityRoom(room.id));
  }else{
    button.className='forum-secondary-button';button.disabled=Boolean(room.is_private);
    button.textContent=room.is_private?'خاص بالدعوة':'انضمام';
    if(!room.is_private)button.addEventListener('click',()=>joinPublicCommunityRoom(room.id));
  }
  action.appendChild(button);body.append(top,description,stats,action);
  const dots=document.createElement('button');dots.type='button';dots.className='forum-card-dots';
  dots.setAttribute('aria-label','خيارات المنتدى');dots.innerHTML='<span class="material-icons-round">more_horiz</span>';
  const menu=document.createElement('div');menu.className='forum-card-menu hidden';
  const share=document.createElement('button');share.type='button';share.textContent='نسخ رابط المنتدى';
  share.addEventListener('click',async()=>{menu.classList.add('hidden');
    const url=new URL(window.location.href);url.search='';url.hash='';url.searchParams.set('forum',String(room.id));
    try{await navigator.clipboard.writeText(url.toString());showToast('تم نسخ رابط المنتدى');}catch(_e){showToast('تعذر النسخ');}});
  menu.appendChild(share);
  if(membership?.status==='active'){
    const open=document.createElement('button');open.type='button';open.textContent='فتح المنتدى';
    open.addEventListener('click',()=>openCommunityRoom(room.id));menu.prepend(open);
  }
  dots.addEventListener('click',event=>{event.stopPropagation();
    document.querySelectorAll('.forum-card-menu').forEach(m=>{if(m!==menu)m.classList.add('hidden');});
    menu.classList.toggle('hidden');});
  card.addEventListener('click',()=>{
    if(membership?.status==='active')openCommunityRoom(room.id);
    else if(!room.is_private)joinPublicCommunityRoom(room.id);
    else showToast('هذا المنتدى خاص بالدعوة');
  });
  card.append(thumb,body,dots,menu);return card;
}
async function loadCommunityRooms(){
  const target=$('#roomList');if(!target || !supabaseClient) return;
  target.innerHTML='<div class="forum-empty-state">جاري تحميل المنتديات...</div>';
  try{
    const {data:rooms,error:roomError}=await supabaseClient.from('community_rooms')
      .select('id,name,description,is_private,owner_id,created_at,updated_at,category,image_url,is_verified')
      .order('updated_at',{ascending:false}).limit(100);
    if(roomError) throw roomError;
    let memberships=[];
    if(currentUser){
      const result=await supabaseClient.from('community_room_members')
        .select('room_id,role,status').eq('user_id',currentUser.id);
      if(result.error) throw result.error;
      memberships=result.data||[];
    }
    communityRoomsCache=Array.isArray(rooms)?rooms:[];
    communityRoomMemberships=new Map(memberships.map(row=>[String(row.room_id),row]));
    try{
      const stats=await forumRpc('get_community_room_stats',{});
      communityRoomStats=new Map((stats||[]).map(r=>[String(r.room_id),Number(r.member_count)||0]));
    }catch(_e){communityRoomStats=new Map();}
    renderForumCategoryBar();renderCommunityRooms();ensureForumPresence();
    trackForumPresence();
  }catch(error){
    target.replaceChildren();
    const note=document.createElement('div');note.className='forum-empty-state forum-error-state';
    note.textContent=error.message||'تعذر تحميل المنتديات. تأكد من تشغيل community-forums.sql في Supabase.';
    target.appendChild(note);
  }
}
async function joinPublicCommunityRoom(roomId){
  if(!forumAuthRequired()) return;
  try{
    await forumRpc('join_community_room',{p_room_id:roomId,p_invite_code:null});
    await loadCommunityRooms();
    await openCommunityRoom(roomId);
    showToast('أصبحت عضوًا في المنتدى');
  }catch(error){showToast(error.message||'تعذر الانضمام إلى المنتدى');}
}
function setForumChatTopbar(roomName){
  const inForum=Boolean(roomName);
  document.body.classList.toggle('forum-chat-open',inForum);
  if(inForum)document.body.classList.remove('forums-open');
  const title=$('#sectionTitle'); if(title) title.textContent=inForum?roomName:'منتديات';
  $('.room-status-icon')?.classList.toggle('hidden',inForum);
  $('#sectionSubtitle')?.classList.add('hidden');
  $('#forumTopActions')?.classList.toggle('hidden',!inForum);
  $('#forumBackButton')?.classList.toggle('hidden',!inForum);
  if(inForum){$('#pinChatTool')?.classList.add('hidden');$('#moreChatTools')?.classList.add('hidden');$('#voiceRoomShortcut')?.classList.add('hidden');$('#voiceShortcut')?.classList.add('hidden');}
}
async function openCommunityRoom(roomId){
  if(!forumAuthRequired()) return;
  const membership=communityRoomMemberships.get(String(roomId));
  if(!membership || membership.status!=='active'){
    showToast('تحتاج إلى الانضمام لهذا المنتدى أولًا');return;
  }
  clearRoomMessagesRealtime();
  try{
    const {data:room,error}=await supabaseClient.from('community_rooms')
      .select('id,name,description,is_private,owner_id,created_at,category,image_url,is_verified').eq('id',roomId).single();
    if(error) throw error;
    activeCommunityRoom=room;
    activeCommunityRoomRole=membership.role||'member';
    setForumChatTopbar(room.name);
    $('#forumSettingsOpen').classList.toggle('hidden',!forumCanManage());
    $('#forumLeaveRoom').classList.toggle('hidden',forumIsOwner());
    $('#roomsPanel').classList.add('hidden');
    $('#roomChatPanel').classList.remove('hidden');
    $('#generalPanel').classList.add('hidden');
    $('#membersPanel').classList.add('hidden');
    $('#filesPanel').classList.add('hidden');
    $('#topicsPanel').classList.add('hidden');
    $$('.room-tab').forEach(button=>{
      const active=button.dataset.tab==='rooms';button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));
    });
    $('#forumFeed').innerHTML='<div class="forum-empty-state">جاري تحميل الرسائل...</div>';
    $('#forumMembersList').innerHTML='<div class="forum-empty-state">جاري تحميل الأعضاء...</div>';
    await Promise.all([loadCommunityRoomMessages(),loadCommunityRoomMembers()]);
    subscribeToCommunityRoomMessages(room.id);
    ensureForumPresence();startForumPresenceHeartbeat();
  }catch(error){showToast(error.message||'تعذر فتح المنتدى');}
}
async function loadCommunityRoomMessages(){
  if(!activeCommunityRoom) return;
  const target=$('#forumFeed');
  const {data,error}=await supabaseClient.from('community_room_messages')
    .select('id,room_id,user_id,content,image_url,sender_name,sender_avatar,created_at,client_message_id')
    .eq('room_id',activeCommunityRoom.id).order('created_at',{ascending:true}).limit(150);
  if(error) throw error;
  target.replaceChildren();
  if(!data?.length){return;}
  data.forEach(message=>target.appendChild(renderCommunityRoomMessage(message)));
  target.scrollTop=target.scrollHeight;
}
function renderCommunityRoomMessage(message){
  const mine=String(message.user_id)===String(currentUser?.id||'');
  const row=document.createElement('article');row.className=`forum-message ${mine?'is-own':''}`;row.dataset.id=String(message.id);if(message.client_message_id)row.dataset.clientId=String(message.client_message_id);
  const avatar=document.createElement('div');avatar.className='forum-message-avatar';
  const avatarUrl=safeAvatarUrl(message.sender_avatar);
  if(avatarUrl){const img=document.createElement('img');img.src=avatarUrl;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';avatar.appendChild(img);}
  else avatar.textContent=initials(message.sender_name);
  const content=document.createElement('div');content.className='forum-message-content';
  const meta=document.createElement('div');meta.className='forum-message-meta';
  const author=document.createElement('b');author.textContent=message.sender_name||'عضو';
  const time=document.createElement('time');time.textContent=forumDate(message.created_at);
  meta.append(author,time);
  const bubble=document.createElement('div');bubble.className='forum-message-bubble';
  if(message.content) bubble.textContent=message.content;
  const imageUrl=String(message.image_url||'').trim();
  if(imageUrl){
    let parsed=null;try{parsed=new URL(imageUrl,window.location.origin)}catch(_error){}
    if(parsed && parsed.protocol==='https:' && parsed.hostname.toLowerCase()==='ik.imagekit.io'){
      const image=document.createElement('img');image.className='forum-message-image';image.src=parsed.href;image.alt='تصميم مشارك من استوديو التخصيص';image.loading='lazy';image.decoding='async';
      image.addEventListener('click',()=>window.open(parsed.href,'_blank','noopener'));
      bubble.appendChild(image);
    }
  }
  content.append(meta,bubble);
  if(message.sending){
    row.classList.add('is-pending');
    const status=document.createElement('small');
    status.className='forum-message-send-status';
    status.textContent='جارٍ الإرسال…';
    content.appendChild(status);
  }
  const canDelete=mine||['owner','admin','moderator'].includes(activeCommunityRoomRole);
  if(canDelete&&!message.sending){
    const popup=document.createElement('div');popup.className='forum-message-delete-popup hidden';
    const remove=document.createElement('button');remove.type='button';remove.textContent='حذف';
    remove.addEventListener('click',event=>{event.stopPropagation();popup.classList.add('hidden');deleteCommunityRoomMessage(message.id,row);});
    popup.appendChild(remove);bubble.appendChild(popup);
    let pressTimer=null;
    const showPopup=()=>{document.querySelectorAll('.forum-message-delete-popup:not(.hidden)').forEach(p=>p.classList.add('hidden'));popup.classList.remove('hidden');};
    const cancelPress=()=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}};
    bubble.addEventListener('pointerdown',event=>{if(event.button!==undefined&&event.button!==0)return;cancelPress();pressTimer=setTimeout(showPopup,500);});
    ['pointerup','pointerleave','pointercancel'].forEach(name=>bubble.addEventListener(name,cancelPress));
    bubble.addEventListener('contextmenu',event=>{event.preventDefault();showPopup();});
  }
  row.append(avatar,content);return row;
}
function addCommunityRoomRealtimeMessage(message){
  if(!message?.id || !activeCommunityRoom || String(message.room_id)!==String(activeCommunityRoom.id)) return;
  const target=$('#forumFeed');
  if(target.querySelector(`[data-id="${CSS.escape(String(message.id))}"]`)) return;
  const pending=message.client_message_id?target.querySelector(`[data-id="${CSS.escape(String(message.client_message_id))}"]`):null;
  if(pending){pending.replaceWith(renderCommunityRoomMessage(message));target.scrollTop=target.scrollHeight;return;}
  target.querySelector('.forum-empty-state')?.remove();
  target.appendChild(renderCommunityRoomMessage(message));target.scrollTop=target.scrollHeight;
}
function subscribeToCommunityRoomMessages(roomId){
  clearRoomMessagesRealtime();
  if(!supabaseClient || !roomId) return;
  roomMessagesChannel=supabaseClient.channel(`community-room-${roomId}`)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'community_room_messages',filter:`room_id=eq.${roomId}`},payload=>addCommunityRoomRealtimeMessage(payload.new))
    .on('postgres_changes',{event:'DELETE',schema:'public',table:'community_room_messages',filter:`room_id=eq.${roomId}`},payload=>{
      const id=payload?.old?.id;if(id) $('#forumFeed')?.querySelector(`[data-id="${CSS.escape(String(id))}"]`)?.remove();
    }).subscribe(status=>{
      if(status==='CHANNEL_ERROR'||status==='TIMED_OUT') console.warn('Community forum realtime channel:',status);
    });
  roomMembersChannel=supabaseClient.channel(`community-room-members-${roomId}`)
    .on('postgres_changes',{event:'*',schema:'public',table:'community_room_members',filter:`room_id=eq.${roomId}`},payload=>{
      if(String(payload?.new?.user_id||'')===String(currentUser?.id||'') && payload?.new?.status && payload.new.status!=='active'){
        showToast('تمت إزالتك من هذا المنتدى');closeCommunityRoomView();return;
      }
      loadCommunityRoomMembers().catch(error=>console.warn('Forum member refresh:',error?.message||error));
    }).subscribe();
}
async function deleteCommunityRoomMessage(messageId,row){
  if(!activeCommunityRoom) return;
  try{
    const {error}=await supabaseClient.from('community_room_messages').delete().eq('id',messageId);
    if(error) throw error;row?.remove();showToast('تم حذف الرسالة');
  }catch(error){showToast(error.message||'تعذر حذف الرسالة');}
}
async function loadCommunityRoomMembers(){
  if(!activeCommunityRoom) return;
  const {data,error}=await supabaseClient.from('community_room_members')
    .select('room_id,user_id,role,status,display_name,avatar_url,joined_at,last_seen_at')
    .eq('room_id',activeCommunityRoom.id).eq('status','active').order('joined_at',{ascending:true});
  if(error) throw error;
  activeCommunityRoomMembers=data||[];
  $('#forumMemberCount').textContent=`${activeCommunityRoomMembers.length} عضو`;
  renderCommunityRoomMembers();
  renderCommunityRoomManageMembers();
  renderForumPresenceList();
}
function forumMemberRow(member,manage=false){
  const row=document.createElement('div');row.className='forum-member-row';
  const avatar=document.createElement('div');avatar.className='forum-member-avatar';
  const url=safeAvatarUrl(member.avatar_url);
  if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';avatar.appendChild(img);}else avatar.textContent=initials(member.display_name);
  const copy=document.createElement('div');copy.className='forum-member-copy';
  const name=document.createElement('b');name.textContent=member.display_name||'عضو';
  const role=document.createElement('small');role.textContent=forumRoleLabel(member.role)+' · '+forumLastSeenLabel(member);copy.append(name,role);
  row.append(avatar,copy);
  if(manage && String(member.user_id)!==String(currentUser?.id||'') && member.role!=='owner'){
    if(forumIsOwner()){
      const select=document.createElement('select');select.className='forum-role-select';select.setAttribute('aria-label',`رتبة ${member.display_name||'العضو'}`);select.dataset.userId=member.user_id;
      [['admin','مشرف إداري'],['moderator','مشرف'],['member','عضو']].forEach(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;option.selected=member.role===value;select.appendChild(option);});
      select.addEventListener('change',async()=>{
        select.disabled=true;
        try{await forumRpc('set_community_room_member_role',{p_room_id:activeCommunityRoom.id,p_user_id:member.user_id,p_role:select.value});await loadCommunityRoomMembers();showToast('تم تحديث رتبة العضو');}
        catch(error){showToast(error.message||'تعذر تغيير الرتبة');select.value=member.role;}
        finally{select.disabled=false;}
      });row.appendChild(select);
    }
    if(forumIsOwner() || (activeCommunityRoomRole==='admin' && member.role==='member')){
      const remove=document.createElement('button');remove.type='button';remove.className='forum-member-remove';remove.textContent='إزالة';
      remove.addEventListener('click',async()=>{
        if(!window.confirm(`إزالة ${member.display_name||'هذا العضو'} من المنتدى؟`)) return;
        remove.disabled=true;
        try{await forumRpc('remove_community_room_member',{p_room_id:activeCommunityRoom.id,p_user_id:member.user_id});await loadCommunityRoomMembers();showToast('تمت إزالة العضو');}
        catch(error){showToast(error.message||'تعذرت إزالة العضو');remove.disabled=false;}
      });row.appendChild(remove);
    }
  }
  return row;
}
function renderCommunityRoomMembers(){
  const target=$('#forumMembersList');target.replaceChildren();
  if(!activeCommunityRoomMembers.length){target.innerHTML='<div class="forum-empty-state">لا يوجد أعضاء بعد.</div>';return;}
  activeCommunityRoomMembers.forEach(member=>target.appendChild(forumMemberRow(member,false)));
}
function renderCommunityRoomManageMembers(){
  const target=$('#forumManageMembersList');if(!target)return;target.replaceChildren();
  if(!activeCommunityRoomMembers.length){target.innerHTML='<div class="forum-empty-state">لا يوجد أعضاء بعد.</div>';return;}
  activeCommunityRoomMembers.forEach(member=>target.appendChild(forumMemberRow(member,true)));
}
async function openCommunityRoomSettings(){
  if(!activeCommunityRoom || !forumCanManage()) return;
  $('#roomSettingsName').value=activeCommunityRoom.name||'';
  $('#roomSettingsDescription').value=activeCommunityRoom.description||'';
  $('#roomSettingsPrivate').checked=Boolean(activeCommunityRoom.is_private);
  roomSettingsCategory=activeCommunityRoom.category||'other';
  roomSettingsImage=activeCommunityRoom.image_url||forumDefaultImage(activeCommunityRoom);
  const drawSettings=()=>{renderForumCategoryPicker('roomSettingsCategories',roomSettingsCategory,id=>{roomSettingsCategory=id;drawSettings();});
    renderForumImagePicker('roomSettingsImages',roomSettingsImage,src=>{roomSettingsImage=src;drawSettings();});};
  drawSettings();
  const owner=forumIsOwner();
  ['roomSettingsName','roomSettingsDescription','roomSettingsPrivate'].forEach(id=>{const field=$(`#${id}`);if(field)field.disabled=!owner;});
  $('#roomSettingsSave').classList.toggle('hidden',!owner);
  $('#forumRotateInvite').classList.toggle('hidden',!owner);
  $('#forumDeleteRoom').classList.toggle('hidden',!owner);
  $('#forumDeleteRoom').parentElement.classList.toggle('hidden',!owner);
  await loadCommunityRoomMembers();
  forumModalOpen('roomSettingsModal');
}
async function getCommunityRoomInviteCode(){
  if(!activeCommunityRoom || !forumCanManage()) throw new Error('ليس لديك صلاحية إدارة الدعوات');
  const {data,error}=await supabaseClient.from('community_room_invites').select('invite_code')
    .eq('room_id',activeCommunityRoom.id).is('revoked_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(error) throw error;
  if(!data?.invite_code) throw new Error('لا يوجد رمز دعوة نشط');
  return data.invite_code;
}
async function processCommunityRoomInviteFromUrl(){
  if(processingRoomInvite) return;
  const params=new URLSearchParams(window.location.search);
  const code=params.get('roomInvite');
  if(!code || !currentUser || !supabaseClient) return;
  if(communityModeration && communityModeration.canRead===false){showToast('لا يمكنك فتح دعوة المنتدى لأن وصولك إلى المجتمع مقيّد');return;}
  processingRoomInvite=true;
  params.delete('roomInvite');
  const query=params.toString();
  history.replaceState({},'',window.location.pathname+(query?`?${query}`:'')+window.location.hash);
  try{
    const roomId=await forumRpc('join_community_room_by_code',{p_invite_code:code});
    showTab('rooms');await loadCommunityRooms();await openCommunityRoom(roomId);
    showToast('تم قبول الدعوة والانضمام إلى المنتدى');
  }catch(error){showToast(error.message||'تعذر استخدام رابط الدعوة');}
  finally{processingRoomInvite=false;}
}
async function closeCommunityRoomView(){
  await touchForumPresence();stopForumPresenceHeartbeat();
  clearRoomMessagesRealtime();activeCommunityRoom=null;trackForumPresence();activeCommunityRoomRole='member';activeCommunityRoomMembers=[];
  setForumChatTopbar(null);
  document.body.classList.add('forums-open');
  $('#roomChatPanel').classList.add('hidden');$('#roomsPanel').classList.remove('hidden');
  await loadCommunityRooms();
}

const forumActionsMenu=$('#forumActionsMenu'),forumActionsDots=$('#forumActionsDots');
function closeForumActionsMenu(){forumActionsMenu?.classList.add('hidden');forumActionsDots?.setAttribute('aria-expanded','false');}
forumActionsDots?.addEventListener('click',event=>{event.stopPropagation();const open=forumActionsMenu?.classList.toggle('hidden')===false;forumActionsDots.setAttribute('aria-expanded',String(open));});
forumActionsMenu?.addEventListener('click',closeForumActionsMenu);
document.addEventListener('click',event=>{if(!event.target.closest('.forum-actions-menu-wrap'))closeForumActionsMenu();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeForumActionsMenu();});
$('#createRoomOpen')?.addEventListener('click',()=>{
  if(!forumAuthRequired()) return;
  $('#roomCreateForm').reset();$('#roomCreatePrivate').checked=true;
  roomCreateCategory=activeForumCategory==='featured'?'wallpapers':activeForumCategory;
  roomCreateImage='assets/profile-covers/cover-01.svg';
  const drawCreate=()=>{renderForumCategoryPicker('roomCreateCategories',roomCreateCategory,id=>{roomCreateCategory=id;drawCreate();});
    renderForumImagePicker('roomCreateImages',roomCreateImage,src=>{roomCreateImage=src;drawCreate();});};
  drawCreate();forumModalOpen('roomCreateModal');$('#roomCreateName').focus();
});
$('#joinRoomOpen')?.addEventListener('click',()=>{
  if(!forumAuthRequired()) return;
  $('#roomJoinForm').reset();forumModalOpen('roomJoinModal');$('#roomJoinCode').focus();
});
$$('[data-close-forum-modal]').forEach(button=>button.addEventListener('click',()=>forumModalClose(button.dataset.closeForumModal)));
$$('.forum-modal').forEach(modal=>modal.addEventListener('click',event=>{if(event.target===modal)forumModalClose(modal.id);}));
$('#refreshRooms')?.addEventListener('click',loadCommunityRooms);
$('#roomCreateImageFile')?.addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{roomCreateImage=await forumImageFileToDataUrl(file);
    renderForumImagePicker('roomCreateImages',roomCreateImage,src=>{roomCreateImage=src;});
    showToast('تم اختيار صورة المنتدى');}
  catch(error){showToast(error.message||'تعذر قراءة الصورة');}
});
$('#roomSettingsImageFile')?.addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file)return;
  try{roomSettingsImage=await forumImageFileToDataUrl(file);
    renderForumImagePicker('roomSettingsImages',roomSettingsImage,src=>{roomSettingsImage=src;});
    showToast('تم اختيار صورة المنتدى');}
  catch(error){showToast(error.message||'تعذر قراءة الصورة');}
});
$('#forumSettingsOpen')?.addEventListener('click',openCommunityRoomSettings);
$('#forumMembersOpen')?.addEventListener('click',async()=>{
  if(!activeCommunityRoom)return;
  forumModalOpen('forumMembersModal');renderForumPresenceList();
  try{await loadCommunityRoomMembers();}catch(_e){}
  renderForumPresenceList();
});
$('#forumBackButton')?.addEventListener('click',async()=>{await closeCommunityRoomView();});
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.forum-message-bubble'))document.querySelectorAll('.forum-message-delete-popup:not(.hidden)').forEach(p=>p.classList.add('hidden'));});
document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelectorAll('.forum-message-delete-popup:not(.hidden)').forEach(p=>p.classList.add('hidden'));});
$('#forumFeed')?.addEventListener('scroll',()=>document.querySelectorAll('.forum-message-delete-popup:not(.hidden)').forEach(p=>p.classList.add('hidden')),{passive:true});
$('#forumLeaveRoom')?.addEventListener('click',async()=>{
  if(!activeCommunityRoom || forumIsOwner()) return;
  if(!window.confirm('هل تريد مغادرة هذا المنتدى؟')) return;
  try{await forumRpc('leave_community_room',{p_room_id:activeCommunityRoom.id});forumModalClose('roomSettingsModal');await closeCommunityRoomView();showToast('غادرت المنتدى');}
  catch(error){showToast(error.message||'تعذرت مغادرة المنتدى');}
});
$('#roomCreateForm')?.addEventListener('submit',async event=>{
  event.preventDefault();if(!forumAuthRequired())return;
  const button=$('#roomCreateSubmit');button.disabled=true;
  try{
    const result=await forumRpc('create_community_room',{
      p_name:$('#roomCreateName').value.trim(),
      p_description:$('#roomCreateDescription').value.trim(),
      p_is_private:$('#roomCreatePrivate').checked,
      p_category:roomCreateCategory,p_image_url:roomCreateImage
    });
    forumModalClose('roomCreateModal');await loadCommunityRooms();
    if(result?.invite_code) await forumCopyText(forumInviteUrl(result.invite_code));
    if(result?.room?.id) await openCommunityRoom(result.room.id);
    showToast('تم إنشاء المنتدى بنجاح');
  }catch(error){showToast(error.message||'تعذر إنشاء المنتدى');}
  finally{button.disabled=false;}
});
$('#roomJoinForm')?.addEventListener('submit',async event=>{
  event.preventDefault();if(!forumAuthRequired())return;
  const button=$('#roomJoinSubmit');button.disabled=true;
  try{
    const id=await forumRpc('join_community_room_by_code',{p_invite_code:$('#roomJoinCode').value.trim()});
    forumModalClose('roomJoinModal');await loadCommunityRooms();await openCommunityRoom(id);showToast('تم الانضمام إلى المنتدى');
  }catch(error){showToast(error.message||'رمز الدعوة غير صالح');}
  finally{button.disabled=false;}
});
$('#roomSettingsForm')?.addEventListener('submit',async event=>{
  event.preventDefault();if(!activeCommunityRoom || !forumIsOwner())return;
  const button=$('#roomSettingsSave');button.disabled=true;
  try{
    const room=await forumRpc('update_community_room',{
      p_room_id:activeCommunityRoom.id,p_name:$('#roomSettingsName').value.trim(),
      p_description:$('#roomSettingsDescription').value.trim(),p_is_private:$('#roomSettingsPrivate').checked,
      p_category:roomSettingsCategory,p_image_url:roomSettingsImage
    });
    activeCommunityRoom={...activeCommunityRoom,...room};
    setForumChatTopbar(activeCommunityRoom.name);
    await loadCommunityRooms();showToast('تم حفظ إعدادات المنتدى');
  }catch(error){showToast(error.message||'تعذر حفظ الإعدادات');}
  finally{button.disabled=false;}
});
$('#forumCopyInvite')?.addEventListener('click',async()=>{
  try{const code=await getCommunityRoomInviteCode();await forumCopyText(forumInviteUrl(code));}
  catch(error){showToast(error.message||'تعذر الحصول على رابط الدعوة');}
});
$('#forumRotateInvite')?.addEventListener('click',async()=>{
  if(!activeCommunityRoom || !forumIsOwner())return;
  if(!window.confirm('إنشاء رمز جديد؟ ستتوقف جميع روابط الدعوة القديمة عن العمل.'))return;
  try{const code=await forumRpc('rotate_community_room_invite',{p_room_id:activeCommunityRoom.id});await forumCopyText(forumInviteUrl(code));showToast('تم إبطال الرمز القديم وإنشاء رمز جديد');}
  catch(error){showToast(error.message||'تعذر تجديد رمز الدعوة');}
});
$('#forumDeleteRoom')?.addEventListener('click',async()=>{
  if(!activeCommunityRoom || !forumIsOwner())return;
  if(!window.confirm(`حذف منتدى «${activeCommunityRoom.name}» وجميع رسائله؟ لا يمكن التراجع عن هذا الإجراء.`))return;
  try{await forumRpc('delete_community_room',{p_room_id:activeCommunityRoom.id});forumModalClose('roomSettingsModal');await closeCommunityRoomView();showToast('تم حذف المنتدى');}
  catch(error){showToast(error.message||'تعذر حذف المنتدى');}
});
function replacePendingCommunityRoomMessage(localId,savedMessage,roomId){
  if(!activeCommunityRoom||String(activeCommunityRoom.id)!==String(roomId))return;
  const target=$('#forumFeed');
  const oldRow=target?.querySelector(`[data-id="${CSS.escape(String(localId))}"]`);
  if(oldRow) oldRow.replaceWith(renderCommunityRoomMessage(savedMessage));
  else addCommunityRoomRealtimeMessage(savedMessage);
}

function removePendingCommunityRoomMessage(localId,roomId){
  if(!activeCommunityRoom||String(activeCommunityRoom.id)!==String(roomId))return;
  const target=$('#forumFeed');
  target?.querySelector(`[data-id="${CSS.escape(String(localId))}"]`)?.remove();
  if(target&&!target.querySelector('.forum-message')){target.replaceChildren();}
}

$('#forumComposer')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const field=$('#forumMessage');
  const text=field.value.trim();
  if(!text||!activeCommunityRoom||!currentUser)return;
  if(!communityModeration.canWrite){showToast('الكتابة في المجتمع موقوفة لحسابك');return;}

  const roomId=String(activeCommunityRoom.id);
  const clientMessageId=createCommunityClientMessageId();
  const metadata=currentUser.user_metadata||{};
  const profile=membersCache.find(member=>String(member?.id||'')===String(currentUser.id))||{};
  const localMessage={
    id:clientMessageId,room_id:roomId,user_id:String(currentUser.id),content:text,image_url:null,
    sender_name:String(profile.name||metadata.full_name||metadata.name||metadata.username||currentUser.email?.split('@')[0]||'عضو'),
    sender_avatar:safeAvatarUrl(profile.avatarUrl||metadata.avatar_url||metadata.avatarUrl||metadata.picture||'')||null,
    created_at:new Date().toISOString(),sending:true
  };
  addCommunityRoomRealtimeMessage(localMessage);
  field.value='';
  field.focus();

  try{
    const sessionResult=await supabaseClient.auth.getSession();
    const token=sessionResult?.data?.session?.access_token;
    if(!token)throw new Error('انتهت جلسة الدخول. سجّل الدخول من جديد.');
    const response=await fetchJson('/api/community/rooms/'+encodeURIComponent(roomId)+'/messages',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      body:JSON.stringify({content:text,clientMessageId})
    });
    if(response?.message) replacePendingCommunityRoomMessage(clientMessageId,response.message,roomId);
    else throw new Error('لم يؤكد الخادم حفظ الرسالة');
  }catch(error){
    let recovered=null;
    try{
      const {data,error:recoveryError}=await supabaseClient.from('community_room_messages')
        .select('id,room_id,user_id,content,image_url,sender_name,sender_avatar,created_at,client_message_id')
        .eq('client_message_id',clientMessageId).eq('room_id',roomId).maybeSingle();
      if(!recoveryError) recovered=data;
    }catch(_recoveryError){}
    if(recovered){
      replacePendingCommunityRoomMessage(clientMessageId,recovered,roomId);
      showToast('تم إرسال الرسالة');
      return;
    }
    removePendingCommunityRoomMessage(clientMessageId,roomId);
    if(activeCommunityRoom&&String(activeCommunityRoom.id)===roomId&&!field.value.trim())field.value=text;
    showToast(error.message||'تعذر إرسال الرسالة');
  }
});


function showTab(tab){
  activeTab = tab;
  if(activeCommunityRoom){
    clearRoomMessagesRealtime();
    activeCommunityRoom=null;activeCommunityRoomRole='member';activeCommunityRoomMembers=[];
  }

  $$('.room-tab').forEach(button => {
    const active = button.dataset.tab === tab;
    button.classList.toggle('active',active);
    button.setAttribute('aria-selected',String(active));
  });

  $('#generalPanel').classList.toggle('hidden',tab !== 'general');
  // Online members + trending topics belong to the general room only;
  // hide the whole rail on other tabs (forums, members, files, topics).
  $('.content-layout')?.classList.toggle('hidden',tab !== 'general');
  const sectionTitles={general:'الغرفة العامة',members:'الأعضاء',files:'الملفات',topics:'المواضيع',rooms:'منتديات'};
  const titleNode=$('#sectionTitle'); if(titleNode) titleNode.textContent=sectionTitles[tab]||'المجتمع';
  document.body.classList.remove('forum-chat-open');
  document.body.classList.toggle('general-room-open',tab==='general');
  document.body.classList.toggle('forums-open',tab==='rooms');
  $('.room-status-icon')?.classList.remove('hidden');
  $('#forumTopActions')?.classList.add('hidden');
  $('#sectionSubtitle')?.classList.toggle('hidden',tab !== 'general');
  $('#pinChatTool')?.classList.toggle('hidden',tab !== 'general');
  $('#moreChatTools')?.classList.toggle('hidden',tab !== 'general');
  $('#voiceRoomShortcut')?.classList.toggle('hidden',tab !== 'general');
  $('#voiceShortcut')?.classList.toggle('hidden',tab !== 'general');
  $('#membersPanel').classList.toggle('hidden',tab !== 'members');
  $('#filesPanel').classList.toggle('hidden',tab !== 'files');
  $('#topicsPanel').classList.toggle('hidden',tab !== 'topics');
  $('#roomsPanel').classList.toggle('hidden',tab !== 'rooms');
  $('#roomChatPanel').classList.add('hidden');

  if(tab==='general')renderGeneralCommunityFeed(false);
  if(tab === 'rooms') loadCommunityRooms();

  if(tab === 'members'){
    showAllMembers();
    loadPrivateConversations();
  }

  if(tab === 'files'){
    renderSharedFiles();
  }
}

$$('.room-tab').forEach(button => {
  button.addEventListener('click',() => showTab(button.dataset.tab));
});

$$('[data-back-general]').forEach(button => {
  button.addEventListener('click',() => showTab('general'));
});

$('#viewMembers')?.addEventListener('click',() => showTab('members'));
$('#clearTopicFilter')?.addEventListener('click',()=>{
  activeCommunityTopic=null;
  renderGeneralCommunityFeed(false);
});

const communityHero=$('#communityHero');
const voiceWorkspace=$('#voiceWorkspace');

function setVoiceWorkspaceView(view='participants'){
  const showChat=view==='chat';
  document.body.classList.toggle('voice-chat-view',showChat);
  const peopleButton=$('#voiceViewParticipants'),chatButton=$('#voiceViewChat'),peopleView=$('#voiceParticipantsView');
  if(peopleButton){peopleButton.classList.toggle('active',!showChat);peopleButton.setAttribute('aria-selected',String(!showChat))}
  if(chatButton){chatButton.classList.toggle('active',showChat);chatButton.setAttribute('aria-selected',String(showChat))}
  if(peopleView)peopleView.classList.toggle('hidden',showChat);
  if(showChat)showTab('general');
}
function showCommunityHero(){
  document.body.classList.remove('voice-room-open','voice-chat-view');
  voiceWorkspace?.classList.add('hidden');
  voiceWorkspace?.setAttribute('aria-hidden','true');
}
async function showVoiceHero(){
  const moderation=await loadCommunityModeration({silent:true});
  if(!moderation||!ensureCommunityPermission('voice'))return;
  document.body.classList.add('voice-room-open');
  voiceWorkspace?.classList.remove('hidden');
  voiceWorkspace?.setAttribute('aria-hidden','false');
  setVoiceWorkspaceView('participants');
  try{
    await ensureVoicePresenceChannel();
    updateVoicePresenceUI();
    refreshVoiceParticipantBlockStatuses(false).catch(()=>{});
  }catch(error){showToast(error.message||'تعذر الاتصال بالغرفة الصوتية')}
}

function currentVoiceProfile(){
  const user=currentUser||{};
  const metadata=user.user_metadata||{};
  const member=membersCache.find(item=>String(item?.id||'')===String(user.id||''))||{};
  const name=String(
    (member.name&&member.name!=='عضو'&&member.name)||
    metadata.full_name||metadata.name||metadata.user_name||
    user.email?.split('@')[0]||'عضو'
  ).trim();
  const avatarUrl=safeAvatarUrl(
    member.avatarUrl||member.avatar_url||
    metadata.avatar_url||metadata.avatarUrl||metadata.picture||''
  );
  return {id:String(user.id||''),name:name||'عضو',avatarUrl};
}

function voicePresenceProfiles(){
  const profiles = new Map();
  const state = voiceChannel?.presenceState?.() || {};

  Object.entries(state).forEach(([key,presences]) => {
    const latest = Array.isArray(presences) ? presences[presences.length - 1] : presences;
    if(!latest) return;

    const id = String(latest.user_id || key || '');
    if(!id) return;

    profiles.set(id,{
      id,
      name:String(latest.name || 'عضو'),
      avatarUrl:String(latest.avatarUrl || latest.avatar_url || latest.picture || '').trim()
    });
  });

  if(voiceJoined && currentUser){
    const me = currentVoiceProfile();
    profiles.set(me.id,me);
  }

  return [...profiles.values()];
}

function voiceParticipantIds(){
  return voicePresenceProfiles()
    .map(profile => profile.id)
    .filter(id => id && (!currentUser || id !== String(currentUser.id)));
}

function voiceVisiblePresenceProfiles(){
  return voicePresenceProfiles().filter(profile=>!voiceBlockedParticipants.has(String(profile.id)));
}
function closeVoiceParticipantMenu(){
  if(voiceParticipantMenuElement){voiceParticipantMenuElement.remove();voiceParticipantMenuElement=null}
}
function appendVoiceMenuAction(menu,label,icon,action,kind=''){
  const button=document.createElement('button');button.type='button';button.className='voice-participant-menu-action'+(kind?' '+kind:'');button.setAttribute('role','menuitem');
  const glyph=document.createElement('span');glyph.className='material-icons-round';glyph.textContent=icon;
  const copy=document.createElement('span');copy.textContent=label;button.append(glyph,copy);
  button.addEventListener('click',async event=>{event.preventDefault();event.stopPropagation();closeVoiceParticipantMenu();await action()});
  menu.appendChild(button);
}
function setVoiceParticipantMuted(userId,muted){
  const id=String(userId||'');if(!id||id===String(currentUser?.id||''))return;
  if(muted)voiceLocallyMutedParticipants.add(id);else voiceLocallyMutedParticipants.delete(id);
  const audio=voicePeers.get(id)?.audio;if(audio)audio.muted=Boolean(muted);
  updateVoicePresenceUI();showToast(muted?'تم كتم صوت هذا العضو لديك فقط':'تم إلغاء كتم صوت العضو لديك');
}
async function blockVoiceParticipant(profile){
  const target=String(profile?.id||'');if(!currentUser||!target||target===String(currentUser.id))return;
  if(!window.confirm(`حظر ${String(profile.name||'هذا العضو')}؟ سيُمنع التواصل بين الحسابين فقط، ولن يتأثر بقية المشاركين.`))return;
  try{
    await fetchJson(`/api/users/${encodeURIComponent(target)}/block`,{method:'POST',headers:{'Content-Type':'application/json',...(await authHeaders())},body:JSON.stringify({})});
    voiceBlockedParticipants.add(target);voiceBlockStatusChecked.add(target);voiceLocallyMutedParticipants.delete(target);closeVoicePeer(target);
    if(voiceChannel&&voiceJoined)voiceChannel.send({type:'broadcast',event:'voice-signal',payload:{type:'blocked',from:String(currentUser.id),to:target}}).catch(()=>{});
    updateVoicePresenceUI();showToast('تم الحظر بين الحسابين. لن تتأثر بقية الغرفة.');
  }catch(error){showToast(error.message||'تعذر حظر هذا العضو')}
}
async function openVoiceParticipantPrivateChat(profile){await openPrivateChat(profile)}
function openVoiceParticipantMenu(profile,trigger){
  closeVoiceParticipantMenu();if(!profile?.id||String(profile.id)===String(currentUser?.id||''))return;
  const id=String(profile.id),muted=voiceLocallyMutedParticipants.has(id),menu=document.createElement('div');
  menu.className='voice-participant-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',`خيارات ${profile.name||'العضو'}`);
  appendVoiceMenuAction(menu,muted?'إلغاء الكتم':'كتم صوت العضو',muted?'volume_up':'volume_off',()=>setVoiceParticipantMuted(id,!muted));
  appendVoiceMenuAction(menu,'مراسلة','chat_bubble_outline',()=>openVoiceParticipantPrivateChat(profile));
  appendVoiceMenuAction(menu,'حظر','block',()=>blockVoiceParticipant(profile),'is-danger');
  document.body.appendChild(menu);
  const rect=trigger.getBoundingClientRect(),width=198,height=menu.offsetHeight||140;
  menu.style.left=Math.max(8,Math.min(window.innerWidth-width-8,rect.left+rect.width-width))+'px';
  menu.style.top=Math.max(8,Math.min(window.innerHeight-height-8,rect.bottom+7))+'px';
  voiceParticipantMenuElement=menu;requestAnimationFrame(()=>menu.classList.add('is-open'));
}
function createVoiceParticipantRow(profile){
  const id=String(profile.id),own=String(currentUser?.id||'')===id,row=document.createElement('article');
  row.className='voice-person';row.dataset.userId=id;if(own)row.classList.add('is-own');
  if(voiceLocallyMutedParticipants.has(id))row.classList.add('is-muted');
  if(voiceAudioMonitors.get(id)?.speaking)row.classList.add('is-speaking');
  const avatar=document.createElement('span');avatar.className='avatar-placeholder';
  const avatarUrl=String(profile.avatarUrl||'').trim();
  if(avatarUrl){const image=document.createElement('img');image.src=avatarUrl;image.alt='';image.loading='lazy';image.decoding='async';avatar.appendChild(image)}
  else avatar.textContent=initials(profile.name);
  const copy=document.createElement('span');copy.className='voice-person-copy';
  const name=document.createElement('b');name.textContent=String(profile.name||'عضو')+(own?' · أنت':'');
  const status=document.createElement('small');status.textContent=own?(voiceMuted?'الميكروفون مكتوم':'أنت في الغرفة'):(voiceLocallyMutedParticipants.has(id)?'مكتوم لديك':'مشارك الآن');
  copy.append(name,status);row.append(avatar,copy);
  if(!own){
    const menuButton=document.createElement('button');menuButton.type='button';menuButton.className='voice-member-menu-button';
    menuButton.setAttribute('aria-label',`خيارات ${profile.name||'العضو'}`);
    menuButton.setAttribute('title','خيارات العضو');
    menuButton.setAttribute('aria-haspopup','menu');
    menuButton.setAttribute('aria-expanded','false');
    menuButton.innerHTML='<span class="material-icons-round" aria-hidden="true">more_vert</span>';
    menuButton.addEventListener('click',event=>{
      event.preventDefault();
      event.stopPropagation();
      openVoiceParticipantMenu(profile,menuButton);
    });
    row.appendChild(menuButton);
  }
  return row;
}
function syncVoiceSlots(){
  const list=$('#voicePeople');if(!list)return;
  const all=voicePresenceProfiles(),active=new Set(all.map(profile=>String(profile.id)));
  for(const id of [...voiceLocallyMutedParticipants])if(!active.has(id))voiceLocallyMutedParticipants.delete(id);
  const profiles=voiceVisiblePresenceProfiles(),fragment=document.createDocumentFragment();
  if(!profiles.length){
    const empty=document.createElement('div');empty.className='voice-empty';
    empty.textContent=all.length?'لا تظهر بعض الحسابات بسبب الحظر المتبادل.':'لا يوجد مشاركون الآن. انضم إلى المكالمة لتبدأ.';
    fragment.appendChild(empty);
  }else profiles.forEach(profile=>fragment.appendChild(createVoiceParticipantRow(profile)));
  list.replaceChildren(fragment);
}
document.addEventListener('pointerdown',event=>{if(!event.target.closest('.voice-participant-menu,.voice-member-menu-button'))closeVoiceParticipantMenu()},{capture:true});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeVoiceParticipantMenu()});
window.addEventListener('resize',closeVoiceParticipantMenu,{passive:true});
async function refreshVoiceParticipantBlockStatuses(force=false){
  if(!currentUser)return;
  const profiles=voicePresenceProfiles().filter(profile=>String(profile.id)!==String(currentUser.id));
  let headers={};
  try{headers=await authHeaders()}catch(_error){return}
  const tasks=profiles.map(profile=>{
    const id=String(profile.id);
    if(!force&&voiceBlockStatusChecked.has(id))return Promise.resolve();
    const existing=voiceBlockStatusTasks.get(id);
    if(existing)return existing;
    const task=(async()=>{
      try{
        const state=await fetchJson(`/api/users/${encodeURIComponent(id)}/block-status`,{headers});
        voiceBlockStatusChecked.add(id);
        if(state?.blockedByViewer||state?.blockedViewer){
          voiceBlockedParticipants.add(id);
          voiceLocallyMutedParticipants.delete(id);
          closeVoicePeer(id);
        }else{
          voiceBlockedParticipants.delete(id);
        }
      }catch(_error){
        // Fail closed: do not establish a voice peer while block status is unknown.
        voiceBlockStatusChecked.delete(id);
        voiceBlockedParticipants.add(id);
        closeVoicePeer(id);
      }finally{
        voiceBlockStatusTasks.delete(id);
      }
    })();
    voiceBlockStatusTasks.set(id,task);
    return task;
  });
  await Promise.all(tasks);
  updateVoicePresenceUI();
}

function updateVoicePresenceUI(){
  syncVoiceSlots();
  if(voiceJoined)activeVoiceCallPeak=Math.max(activeVoiceCallPeak,voicePresenceProfiles().length);
  const count=Math.min(voicePresenceProfiles().length,VOICE_MAX_PARTICIPANTS);
  const online=$('#voiceOnlineCount'),listeners=$('#voiceListenerCount');
  if(online)online.textContent=String(count);if(listeners)listeners.textContent=`${count}/${VOICE_MAX_PARTICIPANTS}`;
  const joinButton=$('#joinVoice');if(joinButton){joinButton.disabled=!voiceJoined&&count>=VOICE_MAX_PARTICIPANTS;joinButton.title=joinButton.disabled?'الغرفة ممتلئة حالياً':''}
  const leaveButton=$('#voiceLeaveCall');if(leaveButton)leaveButton.classList.toggle('is-connected',voiceJoined);
}


function setVoiceSpeaking(peerId,speaking){
  const id=String(peerId||'');
  const row=[...document.querySelectorAll('#voicePeople [data-user-id]')].find(item=>item.dataset.userId===id);
  if(row)row.classList.toggle('is-speaking',Boolean(speaking));
}

function stopVoiceSpeakingMonitor(peerId){
  const id = String(peerId || '');
  const monitor = voiceAudioMonitors.get(id);
  if(!monitor) return;

  cancelAnimationFrame(monitor.raf);
  try{ monitor.source?.disconnect(); }catch(_error){}
  try{ monitor.analyser?.disconnect(); }catch(_error){}
  voiceAudioMonitors.delete(id);
  setVoiceSpeaking(id,false);
}

async function startVoiceSpeakingMonitor(peerId,stream){
  const id = String(peerId || '');
  if(!id || !stream) return;

  stopVoiceSpeakingMonitor(id);

  try{
    if(!voiceAudioContext){
      voiceAudioContext = new (window.AudioContext || window.webkitAudioContext)();
    }

    if(voiceAudioContext.state === 'suspended'){
      await voiceAudioContext.resume();
    }

    const analyser = voiceAudioContext.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.72;

    const source = voiceAudioContext.createMediaStreamSource(stream);
    source.connect(analyser);

    const data = new Uint8Array(analyser.fftSize);
    const monitor = {source,analyser,raf:0,speaking:false};
    voiceAudioMonitors.set(id,monitor);

    const tick = () => {
      const current = voiceAudioMonitors.get(id);
      if(current !== monitor) return;

      analyser.getByteTimeDomainData(data);

      let sum = 0;
      for(let i = 0; i < data.length; i += 1){
        const normalized = (data[i] - 128) / 128;
        sum += normalized * normalized;
      }

      const rms = Math.sqrt(sum / data.length);
      const threshold = monitor.speaking ? 0.035 : 0.055;
      const nextSpeaking = rms > threshold;

      if(nextSpeaking !== monitor.speaking){
        monitor.speaking = nextSpeaking;
        setVoiceSpeaking(id,nextSpeaking);
      }

      monitor.raf = requestAnimationFrame(tick);
    };

    tick();
  }catch(_error){
    // Visual speaking detection is optional; the audio call remains active.
  }
}

function setVoiceButtonState(active){
  const button=$('#joinVoice');if(!button)return;
  if(active){
    button.innerHTML=voiceMuted?'<span>تشغيل الميكروفون</span><span class="material-icons-round">mic</span>':'<span>كتم الميكروفون</span><span class="material-icons-round">mic_off</span>';
    button.classList.add('voice-connected');button.classList.toggle('voice-muted',voiceMuted);button.setAttribute('aria-pressed',String(voiceMuted));
  }else{
    button.innerHTML='<span>انضم إلى المكالمة</span><span class="material-icons-round">mic</span>';
    button.classList.remove('voice-connected','voice-muted');button.removeAttribute('aria-pressed');
  }
  updateVoicePresenceUI();
}

function removeVoiceAudio(peerId){
  const safe = String(peerId).replace(/[^a-zA-Z0-9_-]/g,'_');
  const audio = document.getElementById(`voice-audio-${safe}`);
  if(audio) audio.remove();
}

function closeVoicePeer(peerId){
  const id = String(peerId || '');
  const entry = voicePeers.get(id);
  if(entry){
    try{ entry.pc.close(); }catch(_error){}
    if(entry.audio) entry.audio.remove();
  }
  voicePeers.delete(id);
  voiceIceQueues.delete(id);
  stopVoiceSpeakingMonitor(id);
  updateVoicePresenceUI();
}

function createVoicePeer(peerId,initiator){
  peerId = String(peerId);
  if(!voiceLocalStream || !voiceChannel || !peerId) return null;

  const existing = voicePeers.get(peerId);
  if(existing) return existing.pc;

  const pc = new RTCPeerConnection({
    iceServers:[
      {urls:'stun:stun.l.google.com:19302'},
      {urls:'stun:stun1.l.google.com:19302'}
    ]
  });

  voiceLocalStream.getTracks().forEach(track => pc.addTrack(track,voiceLocalStream));

  const entry = {pc,audio:null,remoteDescription:false};
  voicePeers.set(peerId,entry);
  voiceIceQueues.set(peerId,[]);

  pc.onicecandidate = event => {
    if(!event.candidate || !voiceChannel) return;
    voiceChannel.send({
      type:'broadcast',
      event:'voice-signal',
      payload:{
        type:'candidate',
        from:String(currentUser.id),
        to:peerId,
        candidate:event.candidate.toJSON ? event.candidate.toJSON() : event.candidate
      }
    }).catch(()=>{});
  };

  pc.ontrack = event => {
    const stream = event.streams?.[0];
    if(!stream) return;

    let audio = entry.audio;
    if(!audio){
      audio = document.createElement('audio');
      audio.id = `voice-audio-${peerId.replace(/[^a-zA-Z0-9_-]/g,'_')}`;
      audio.autoplay = true;
      audio.playsInline = true;
      audio.controls = false;
      audio.hidden = true;
      document.body.appendChild(audio);
      entry.audio = audio;
    }

    audio.srcObject = stream;
    audio.muted = voiceLocallyMutedParticipants.has(String(peerId));
    audio.play().catch(() => {});
    startVoiceSpeakingMonitor(peerId,stream).catch(()=>{});
  };

  pc.onconnectionstatechange = () => {
    const state = pc.connectionState;
    if(state === 'failed' || state === 'closed') closeVoicePeer(peerId);
  };

  if(initiator){
    pc.createOffer({offerToReceiveAudio:true})
      .then(offer => pc.setLocalDescription(offer).then(() => offer))
      .then(offer => voiceChannel?.send({
        type:'broadcast',
        event:'voice-signal',
        payload:{
          type:'offer',
          from:String(currentUser.id),
          to:peerId,
          description:offer
        }
      }))
      .catch(() => showToast('تعذر إنشاء اتصال صوتي مع أحد الأعضاء'));
  }

  return pc;
}

async function flushVoiceIce(peerId){
  const entry = voicePeers.get(String(peerId));
  const queue = voiceIceQueues.get(String(peerId)) || [];
  if(!entry?.remoteDescription || !queue.length) return;

  while(queue.length){
    const candidate = queue.shift();
    try{ await entry.pc.addIceCandidate(candidate); }catch(_error){}
  }
}

async function handleVoiceSignal(payload){
  if(!voiceJoined || !payload || !currentUser) return;

  const from = String(payload.from || '');
  const to = String(payload.to || '');
  if(!from || !to || to !== String(currentUser.id) || from === String(currentUser.id)) return;

  if(payload.type === 'blocked'){
    try{
      const state=await fetchJson(`/api/users/${encodeURIComponent(from)}/block-status`,{headers:await authHeaders()});
      if(state?.blockedByViewer||state?.blockedViewer){voiceBlockedParticipants.add(from);voiceBlockStatusChecked.add(from);closeVoicePeer(from);updateVoicePresenceUI()}
    }catch(_error){}
    return;
  }
  if(voiceBlockedParticipants.has(from))return;
  if(payload.type === 'bye'){
    closeVoicePeer(from);
    return;
  }

  let pc = voicePeers.get(from)?.pc;
  if(!pc) pc = createVoicePeer(from,false);
  const entry = voicePeers.get(from);
  if(!entry) return;

  try{
    if(payload.type === 'offer'){
      await pc.setRemoteDescription(new RTCSessionDescription(payload.description));
      entry.remoteDescription = true;
      await flushVoiceIce(from);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await voiceChannel?.send({
        type:'broadcast',
        event:'voice-signal',
        payload:{
          type:'answer',
          from:String(currentUser.id),
          to:from,
          description:answer
        }
      });
      return;
    }

    if(payload.type === 'answer'){
      await pc.setRemoteDescription(new RTCSessionDescription(payload.description));
      entry.remoteDescription = true;
      await flushVoiceIce(from);
      return;
    }

    if(payload.type === 'candidate'){
      const candidate = new RTCIceCandidate(payload.candidate);
      if(entry.remoteDescription) await pc.addIceCandidate(candidate);
      else voiceIceQueues.get(from)?.push(candidate);
    }
  }catch(_error){
    closeVoicePeer(from);
  }
}

async function syncVoicePeers(){
  updateVoicePresenceUI();
  if(!voiceJoined||!voiceChannel||!currentUser)return;
  await refreshVoiceParticipantBlockStatuses(false).catch(()=>{});
  const ids=voiceParticipantIds().filter(id=>
    voiceBlockStatusChecked.has(String(id))&&
    !voicePeers.has(String(id))&&
    !voiceBlockedParticipants.has(String(id))
  );
  for(const peerId of ids){
    const initiator=String(currentUser.id)<String(peerId);
    createVoicePeer(peerId,initiator);
  }
}

async function ensureVoicePresenceChannel(){
  // Prevent race conditions when the user opens the voice room and
  // immediately presses "Join". All concurrent calls share one promise.
  if(!supabaseClient) return null;

  if(voiceReadyPromise){
    return voiceReadyPromise;
  }

  if(voiceChannel){
    return voiceChannel;
  }

  const presenceKey = String(
    currentUser?.id || `guest-${Math.random().toString(36).slice(2,9)}`
  );

  voiceChannel = supabaseClient.channel('wallpaperhub-public-voice',{
    config:{
      broadcast:{ack:true},
      presence:{key:presenceKey}
    }
  });

  voiceChannel
    .on('broadcast',{event:'voice-signal'},({payload}) => handleVoiceSignal(payload))
    .on('presence',{event:'sync'},() => {
      updateVoicePresenceUI();
      refreshVoiceCallMessages();
      syncVoicePeers();
    })
    .on('presence',{event:'join'},() => {
      updateVoicePresenceUI();
      refreshVoiceCallMessages();
      syncVoicePeers();
    })
    .on('presence',{event:'leave'},payload => {
      const ids = new Set();
      if(payload?.key) ids.add(String(payload.key));
      (payload?.leftPresences || []).forEach(item => {
        if(item?.user_id) ids.add(String(item.user_id));
      });

      ids.forEach(id => {
        voiceLocallyMutedParticipants.delete(id);
        voiceBlockedParticipants.delete(id);
        voiceBlockStatusChecked.delete(id);
        closeVoicePeer(id);
      });

      updateVoicePresenceUI();
    });

  voiceReadyPromise = new Promise((resolve,reject) => {
    let settled = false;

    const timer = setTimeout(() => {
      if(settled) return;
      settled = true;
      reject(new Error('تعذر الاتصال بغرفة الصوت'));
    },8000);

    voiceChannel.subscribe(channelStatus => {
      if(settled) return;

      if(channelStatus === 'SUBSCRIBED'){
        settled = true;
        clearTimeout(timer);
        resolve(channelStatus);
        return;
      }

      if(channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT'){
        settled = true;
        clearTimeout(timer);
        reject(new Error('تعذر الاتصال بغرفة الصوت'));
      }
    });
  });

  try{
    const status = await voiceReadyPromise;

    if(status !== 'SUBSCRIBED' || !voiceChannel){
      throw new Error('تعذر الاتصال بغرفة الصوت');
    }

    updateVoicePresenceUI();
    return voiceChannel;
  }catch(error){
    const failedChannel = voiceChannel;
    voiceChannel = null;

    if(supabaseClient && failedChannel){
      try{ await supabaseClient.removeChannel(failedChannel); }catch(_error){}
    }

    throw error;
  }finally{
    voiceReadyPromise = null;
  }
}

async function leaveVoiceRoom(){
  if(voiceChannel && currentUser && voiceJoined){
    const leavingCallId = activeVoiceCallId || latestActiveVoiceCall()?.callId || null;
    const countBeforeLeave = voicePresenceProfiles().length;
    activeVoiceCallPeak = Math.max(activeVoiceCallPeak,countBeforeLeave || 1);
    if(leavingCallId && countBeforeLeave <= 1){
      try{ await postVoiceCallEvent('end',leavingCallId,activeVoiceCallPeak); }
      catch(error){ console.warn('VOICE CALL END EVENT ERROR:',error?.message || error); }
    }
    for(const peerId of voicePeers.keys()){
      voiceChannel.send({
        type:'broadcast',
        event:'voice-signal',
        payload:{
          type:'bye',
          from:String(currentUser.id),
          to:String(peerId)
        }
      }).catch(()=>{});
    }
  }

  for(const peerId of [...voicePeers.keys()]) closeVoicePeer(peerId);

  if(voiceLocalStream){
    voiceLocalStream.getTracks().forEach(track => track.stop());
    voiceLocalStream = null;
  }

  for(const id of [...voiceAudioMonitors.keys()]) stopVoiceSpeakingMonitor(id);

  if(voiceChannel && supabaseClient){
    try{ await supabaseClient.removeChannel(voiceChannel); }catch(_error){}
  }

  voiceChannel = null;
  voiceReadyPromise = null;
  voiceJoined = false;
  activeVoiceCallId = null;
  activeVoiceCallPeak = 1;
  clearInterval(voiceModerationPollTimer);
  voiceModerationPollTimer=null;
  voiceMuted = false;
  voiceLocallyMutedParticipants.clear();
  voiceBlockedParticipants.clear();
  voiceBlockStatusChecked.clear();
  voiceBlockStatusTasks.clear();
  closeVoiceParticipantMenu();
  setVoiceButtonState(false);

}

function startVoiceModerationPolling(){
  clearInterval(voiceModerationPollTimer);
  voiceModerationPollTimer=setInterval(async()=>{
    if(!voiceJoined){
      clearInterval(voiceModerationPollTimer);
      voiceModerationPollTimer=null;
      return;
    }
    const state=await loadCommunityModeration({silent:true});
    await refreshVoiceParticipantBlockStatuses(true).catch(()=>{});
    if(state && !state.canVoice){
      await leaveVoiceRoom();
      showCommunityHero();
      showToast(state.communityBanned
        ? 'تم استبعادك من المجتمع، وتم إخراجك من الغرفة الصوتية.'
        : 'تم تجميد المحادثة الصوتية لحسابك، وتم إخراجك من الغرفة.');
    }
  },15000);
}

async function joinRealVoiceRoom(){
  if(voiceJoined) return;

  if(!currentUser){
    showToast('سجّل الدخول أولًا للانضمام إلى المحادثة الصوتية');
    return;
  }

  if(!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection){
    showToast('هذا المتصفح لا يدعم المكالمة الصوتية');
    return;
  }

  if(!supabaseClient){
    showToast('جاري تجهيز الاتصال، حاول مرة أخرى بعد لحظة');
    return;
  }

  const moderation=await loadCommunityModeration({silent:true});
  if(!moderation || !ensureCommunityPermission('voice')) return;

  const readyChannel = await ensureVoicePresenceChannel();

  if(!readyChannel || !voiceChannel){
    throw new Error('تعذر تجهيز الاتصال الصوتي، حاول مرة أخرى');
  }

  const currentCount = voicePresenceProfiles().length;
  const shouldAnnounceCall = currentCount === 0 && !latestActiveVoiceCall();
  if(currentCount >= VOICE_MAX_PARTICIPANTS){
    updateVoicePresenceUI();
    showToast('الغرفة الصوتية ممتلئة حاليًا');
    return;
  }

  try{
    voiceLocalStream = await navigator.mediaDevices.getUserMedia({
      audio:{
        echoCancellation:true,
        noiseSuppression:true,
        autoGainControl:true
      },
      video:false
    });

    if(!voiceAudioContext){
      voiceAudioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if(voiceAudioContext.state === 'suspended'){
      await voiceAudioContext.resume().catch(()=>{});
    }

    const me = currentVoiceProfile();

    if(!voiceChannel){
      throw new Error('تعذر تجهيز غرفة الصوت');
    }

    await voiceChannel.track({
      user_id:me.id,
      name:me.name,
      avatarUrl:me.avatarUrl
    });

    voiceJoined = true;
    voiceMuted = false;
    const existingCall = latestActiveVoiceCall();
    activeVoiceCallId = existingCall?.callId || (shouldAnnounceCall ? `voice-${Date.now()}-${String(currentUser.id).slice(0,8)}` : null);
    activeVoiceCallPeak = Math.max(1,voicePresenceProfiles().length);
    if(shouldAnnounceCall && activeVoiceCallId){
      try{ await postVoiceCallEvent('start',activeVoiceCallId,Math.max(1,voicePresenceProfiles().length)); }
      catch(error){ console.warn('VOICE CALL START EVENT ERROR:',error?.message || error); }
    }
    startVoiceModerationPolling();
    setVoiceButtonState(true);
    updateVoicePresenceUI();
    await refreshVoiceParticipantBlockStatuses(true).catch(()=>{});
    startVoiceSpeakingMonitor(me.id,voiceLocalStream).catch(()=>{});
    await syncVoicePeers();

    const total = voicePresenceProfiles().length;
    if(total > VOICE_MAX_PARTICIPANTS){
      await leaveVoiceRoom();
      showToast('الغرفة امتلأت قبل اكتمال انضمامك');
      return;
    }

    showToast('تم الاتصال بالغرفة الصوتية 🎙️');
  }catch(error){
    await leaveVoiceRoom();
    showToast(error.message || 'تعذر بدء المكالمة الصوتية');
  }
}

// مكالمة فيديو جماعية حقيقية عبر WebRTC + Supabase Realtime.
// لا يتم حفظ الصوت/الفيديو أو إنشاء سجل دائم؛ الحضور والإشارات مؤقتة وتختفي بإزالة القناة.
const videoCallScreen = $('#videoCallScreen');
function videoProfiles(){
  const profiles=new Map();
  const state=videoChannel?.presenceState?.()||{};
  Object.entries(state).forEach(([key,list])=>{
    const item=Array.isArray(list)?list[list.length-1]:list;
    if(!item)return;
    const id=String(item.user_id||key||'');if(!id)return;
    profiles.set(id,{
      id,
      name:String(item.name||'عضو'),
      avatarUrl:String(item.avatarUrl||''),
      micMuted:Boolean(item.micMuted),
      cameraOff:Boolean(item.cameraOff)
    });
  });
  if(videoJoined&&currentUser){
    const me=currentVoiceProfile();
    profiles.set(me.id,{...me,micMuted:videoMicMuted,cameraOff:videoCameraOff});
  }
  return [...profiles.values()].slice(0,VIDEO_MAX_PARTICIPANTS);
}
function renderVideoTiles(){
  const grid=$('#videoCallGrid');if(!grid)return;
  const profiles=videoProfiles();
  const me=currentVoiceProfile();
  const all=profiles.length?profiles:[{...me,micMuted:videoMicMuted,cameraOff:videoCameraOff}];
  $('#videoParticipantCount').textContent=String(all.length);
  grid.dataset.count=String(all.length);

  const previousStreams=new Map();
  grid.querySelectorAll('video[data-user-id]').forEach(video=>{
    if(video.srcObject)previousStreams.set(String(video.dataset.userId),video.srcObject);
  });
  grid.innerHTML='';

  all.forEach(profile=>{
    const isSelf=String(profile.id)===String(me.id);
    const cameraOff=isSelf?videoCameraOff:Boolean(profile.cameraOff);
    const micMuted=isSelf?videoMicMuted:Boolean(profile.micMuted);
    const tile=document.createElement('article');
    tile.className='video-tile'+(isSelf?' video-tile-self':'')+(cameraOff?' is-camera-off':'');

    const video=document.createElement('video');
    video.className='video-stream';
    video.autoplay=true;
    video.playsInline=true;
    video.muted=isSelf;
    video.dataset.userId=String(profile.id);

    const avatar=document.createElement('div');
    avatar.className='video-person-avatar';
    avatar.textContent=initials(profile.name);
    if(profile.avatarUrl){
      avatar.style.backgroundImage='linear-gradient(rgba(8,14,30,.25),rgba(8,14,30,.5)),url("'+profile.avatarUrl.replace(/["\\]/g,'')+'")';
    }

    const stream=isSelf&&videoLocalStream?videoLocalStream:previousStreams.get(String(profile.id));
    if(stream){
      video.srcObject=stream;
      const liveTrack=(stream.getVideoTracks?.()||[]).find(track=>track.readyState==='live'&&track.enabled!==false);
      if(liveTrack&&!cameraOff){
        const reveal=()=>{
          video.style.opacity='1';
          avatar.style.opacity='0';
          avatar.style.transform='scale(.96)';
        };
        video.onloadedmetadata=()=>video.play().then(reveal).catch(()=>{});
        video.play().then(reveal).catch(()=>{});
      }
    }

    const name=document.createElement('span');
    name.className='video-tile-name';
    const b=document.createElement('b');
    b.textContent=isSelf?'أنت':profile.name;
    name.appendChild(b);
    if(isSelf){
      const you=document.createElement('small');
      you.className='video-tile-you';
      you.textContent='أنت';
      name.appendChild(you);
    }

    const mic=document.createElement('span');
    mic.className='video-tile-mic'+(micMuted?' muted':'');
    const micIcon=document.createElement('i');
    micIcon.className='material-icons-round';
    micIcon.textContent=micMuted?'mic_off':'mic';
    mic.appendChild(micIcon);

    tile.append(video,avatar);
    if(cameraOff){
      const cameraState=document.createElement('span');
      cameraState.className='video-tile-camera-state';
      const cameraIcon=document.createElement('i');
      cameraIcon.className='material-icons-round';
      cameraIcon.textContent='videocam_off';
      cameraState.append(cameraIcon,document.createTextNode('الكاميرا متوقفة'));
      tile.appendChild(cameraState);
    }
    tile.append(name,mic);
    grid.appendChild(tile);
  });
}
function updateVideoPresence(){
  if(!videoJoined||!videoChannel||!currentUser)return;
  const profile=currentVoiceProfile();
  Promise.resolve(videoChannel.track({
    user_id:profile.id,
    name:profile.name,
    avatarUrl:profile.avatarUrl,
    micMuted:videoMicMuted,
    cameraOff:videoCameraOff
  })).catch(()=>{});
}
function updateVideoControls(){
  const mic=$('#videoMicToggle');
  const camera=$('#videoCameraToggle');
  if(mic){
    mic.classList.toggle('is-off',videoMicMuted);
    mic.setAttribute('aria-pressed',String(videoMicMuted));
    mic.setAttribute('aria-label',videoMicMuted?'تشغيل الميكروفون':'كتم الميكروفون');
    $('#videoMicLabel').textContent=videoMicMuted?'الميكروفون مكتوم':'الميكروفون يعمل';
    mic.querySelector('.material-icons-round').textContent=videoMicMuted?'mic_off':'mic';
  }
  if(camera){
    camera.classList.toggle('is-off',videoCameraOff);
    camera.setAttribute('aria-pressed',String(videoCameraOff));
    camera.setAttribute('aria-label',videoCameraOff?'تشغيل الكاميرا':'إيقاف الكاميرا');
    $('#videoCameraLabel').textContent=videoCameraOff?'الكاميرا متوقفة':'الكاميرا تعمل';
    camera.querySelector('.material-icons-round').textContent=videoCameraOff?'videocam_off':'videocam';
  }
  const status=$('#videoCallStatusText');
  if(status)status.textContent=videoMicMuted&&videoCameraOff?'الميكروفون والكاميرا متوقفان':videoMicMuted?'الميكروفون مكتوم':videoCameraOff?'الكاميرا متوقفة':'أنت متصل بالغرفة';
}
function attachVideoStream(userId,stream){
  const video=$('#videoCallGrid video[data-user-id="'+CSS.escape(String(userId))+'"]');
  if(!video)return;
  video.srcObject=stream;
  const tile=video.closest('.video-tile');
  const avatar=tile?.querySelector('.video-person-avatar');
  const showVideo=()=>{
    if(avatar){avatar.style.opacity='0';avatar.style.transform='scale(.96)'}
    if(tile)tile.classList.add('has-video');
    video.style.opacity='1';
  };
  video.onloadedmetadata=()=>video.play().then(showVideo).catch(()=>{});
  video.play().then(showVideo).catch(()=>{});
  if(stream.getVideoTracks().some(track=>track.readyState==='live'))showVideo();
}
function closeVideoPeer(peerId){
  const id=String(peerId||''),entry=videoPeers.get(id);
  if(entry){try{entry.pc.close()}catch(_){} }
  videoPeers.delete(id);videoIceQueues.delete(id);
}
function createVideoPeer(peerId,initiator){
  peerId=String(peerId);
  if(!videoLocalStream||!videoChannel||!peerId)return null;
  const existing=videoPeers.get(peerId);if(existing)return existing.pc;
  const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]});
  videoLocalStream.getTracks().forEach(track=>pc.addTrack(track,videoLocalStream));
  const entry={pc,remoteDescription:false};videoPeers.set(peerId,entry);videoIceQueues.set(peerId,[]);
  pc.onicecandidate=e=>{if(e.candidate)videoChannel?.send({type:'broadcast',event:'video-signal',payload:{type:'candidate',from:String(currentUser.id),to:peerId,candidate:e.candidate.toJSON?e.candidate.toJSON():e.candidate}}).catch(()=>{});};
  pc.ontrack=e=>{const stream=e.streams?.[0];if(stream)attachVideoStream(peerId,stream)};
  pc.onconnectionstatechange=()=>{if(['failed','closed'].includes(pc.connectionState))closeVideoPeer(peerId)};
  if(initiator){pc.createOffer().then(o=>pc.setLocalDescription(o).then(()=>o)).then(o=>videoChannel?.send({type:'broadcast',event:'video-signal',payload:{type:'offer',from:String(currentUser.id),to:peerId,description:o}})).catch(()=>showToast('تعذر إنشاء اتصال فيديو مع أحد الأعضاء'));}
  return pc;
}
async function flushVideoIce(peerId){const entry=videoPeers.get(String(peerId)),queue=videoIceQueues.get(String(peerId))||[];if(!entry?.remoteDescription)return;while(queue.length){try{await entry.pc.addIceCandidate(queue.shift())}catch(_){}}}
async function handleVideoSignal(payload){
  if(!videoJoined||!payload||!currentUser)return;
  const from=String(payload.from||''),to=String(payload.to||'');if(!from||to!==String(currentUser.id)||from===String(currentUser.id))return;
  if(payload.type==='bye'){closeVideoPeer(from);return}
  let pc=videoPeers.get(from)?.pc;if(!pc)pc=createVideoPeer(from,false);const entry=videoPeers.get(from);if(!entry)return;
  try{
    if(payload.type==='offer'){
      await pc.setRemoteDescription(new RTCSessionDescription(payload.description));entry.remoteDescription=true;await flushVideoIce(from);
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
      await videoChannel?.send({type:'broadcast',event:'video-signal',payload:{type:'answer',from:String(currentUser.id),to:from,description:answer}});
    }else if(payload.type==='answer'){
      await pc.setRemoteDescription(new RTCSessionDescription(payload.description));entry.remoteDescription=true;await flushVideoIce(from);
    }else if(payload.type==='candidate'){
      const c=new RTCIceCandidate(payload.candidate);if(entry.remoteDescription)await pc.addIceCandidate(c);else videoIceQueues.get(from)?.push(c);
    }
  }catch(_){closeVideoPeer(from)}
}
async function syncVideoPeers(){
  renderVideoTiles();if(!videoJoined||!videoChannel||!currentUser)return;
  for(const profile of videoProfiles()){
    if(profile.id===String(currentUser.id)||videoPeers.has(profile.id))continue;
    createVideoPeer(profile.id,String(currentUser.id)<String(profile.id));
  }
  for(const id of [...videoPeers.keys()])if(!videoProfiles().some(p=>p.id===id))closeVideoPeer(id);
}
async function ensureVideoChannel(){
  if(videoChannel)return videoChannel;if(videoReadyPromise)return videoReadyPromise;if(!supabaseClient)throw new Error('تعذر تجهيز الاتصال');
  videoChannel=supabaseClient.channel('wallpaperhub-public-video-call',{config:{broadcast:{ack:true},presence:{key:String(currentUser.id)}}});
  videoChannel.on('broadcast',{event:'video-signal'},({payload})=>handleVideoSignal(payload))
    .on('presence',{event:'sync'},syncVideoPeers)
    .on('presence',{event:'join'},syncVideoPeers)
    .on('presence',{event:'leave'},({key,leftPresences})=>{const ids=new Set([String(key||''),...(leftPresences||[]).map(p=>String(p.user_id||''))]);ids.forEach(id=>closeVideoPeer(id));syncVideoPeers()});
  videoReadyPromise=new Promise((resolve,reject)=>{let settled=false;const timer=setTimeout(()=>{if(!settled){settled=true;reject(new Error('تعذر الاتصال بغرفة الفيديو'))}},8000);videoChannel.subscribe(status=>{if(settled)return;if(status==='SUBSCRIBED'){settled=true;clearTimeout(timer);resolve(videoChannel)}else if(['CHANNEL_ERROR','TIMED_OUT'].includes(status)){settled=true;clearTimeout(timer);reject(new Error('تعذر الاتصال بغرفة الفيديو'))}})});
  try{return await videoReadyPromise}catch(e){if(videoChannel&&supabaseClient)await supabaseClient.removeChannel(videoChannel).catch(()=>{});videoChannel=null;throw e}finally{videoReadyPromise=null}
}
async function openVideoCall(){
  if(!currentUser){showToast('سجّل الدخول أولاً لبدء مكالمة الفيديو');return}
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection){
    showToast('افتح الموقع عبر HTTPS ومتصفح يدعم الكاميرا');return;
  }
  if(videoJoined)return;
  const moderation = await loadCommunityModeration({silent:true});
  if(moderation?.communityBanned){ showToast(moderation.communityBanPermanent ? 'تم استبعادك من المجتمع بشكل دائم.' : `تم استبعادك من المجتمع إلى تاريخ ${timeOfDate(moderation.communityBanUntil)}.`); return; }
  if(showCallBanNotice(moderation,'video')) return;
  if(moderation && !moderation.canVoice){ showCallBanNotice(moderation,'voice'); return; }
  try{
    // اطلب إذن الكاميرا والميكروفون مباشرة من ضغطة المستخدم قبل طلبات الشبكة.
    try{
      videoLocalStream=await navigator.mediaDevices.getUserMedia({
        audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},
        video:{facingMode:{ideal:'user'},width:{ideal:640},height:{ideal:480}}
      });
    }catch(mediaError){
      const name=mediaError?.name||'';
      const message=name==='NotAllowedError'||name==='PermissionDeniedError'
        ? 'اسمح للمتصفح باستخدام الكاميرا والميكروفون من إعدادات الموقع'
        : name==='NotFoundError'||name==='DevicesNotFoundError'
          ? 'لم يتم العثور على كاميرا أو ميكروفون في الجهاز'
          : name==='NotReadableError'||name==='TrackStartError'
            ? 'الكاميرا مشغولة بتطبيق آخر. أغلقه ثم حاول مجددًا'
            : name==='OverconstrainedError'
              ? 'تعذر تشغيل الكاميرا بالإعدادات الحالية'
              : 'تعذر فتح الكاميرا. تحقق من أذونات الموقع وإعدادات الجهاز';
      showToast(message);
      if(videoLocalStream){videoLocalStream.getTracks().forEach(t=>t.stop());videoLocalStream=null}
      return;
    }
    await fetchJson('/api/community/video-call/authorize',{method:'POST',headers:{'Content-Type':'application/json',...(await authHeaders())},body:JSON.stringify({action:'join'})});
    const moderation=await loadCommunityModeration({silent:true});
    if(!moderation||!ensureCommunityPermission('voice')){videoLocalStream?.getTracks().forEach(t=>t.stop());videoLocalStream=null;return}
    if(voiceJoined)await leaveVoiceRoom();
    const channel=await ensureVideoChannel();
    if(videoProfiles().length>=VIDEO_MAX_PARTICIPANTS){
      videoLocalStream?.getTracks().forEach(t=>t.stop());videoLocalStream=null;
      showToast('مكالمة الفيديو ممتلئة حالياً');return;
    }
    const profile=currentVoiceProfile();
    videoMicMuted=false;videoCameraOff=false;
    await channel.track({user_id:profile.id,name:profile.name,avatarUrl:profile.avatarUrl,micMuted:false,cameraOff:false,joined_at:Date.now()});
    videoJoined=true;
    communityHero?.classList.add('hidden');$('.room-tabs')?.classList.add('hidden');$('.content-layout')?.classList.add('hidden');$$('.secondary-panel').forEach(p=>p.classList.add('hidden'));
    videoCallScreen?.classList.remove('hidden');videoCallScreen?.setAttribute('aria-hidden','false');document.body.classList.add('video-call-open');
    updateVideoControls();
    renderVideoTiles();await syncVideoPeers();startVideoModerationPolling();
  }catch(error){
    await leaveVideoCall();
    showToast(error.message||'تعذر بدء مكالمة الفيديو');
  }
}
async function leaveVideoCall(){
  if(videoChannel&&videoJoined&&currentUser){for(const id of videoPeers.keys())videoChannel.send({type:'broadcast',event:'video-signal',payload:{type:'bye',from:String(currentUser.id),to:String(id)}}).catch(()=>{});}
  for(const id of [...videoPeers.keys()])closeVideoPeer(id);
  if(videoLocalStream){videoLocalStream.getTracks().forEach(track=>track.stop());videoLocalStream=null}
  if(videoChannel&&supabaseClient){try{await videoChannel.untrack()}catch(_){}try{await supabaseClient.removeChannel(videoChannel)}catch(_){}}
  videoChannel=null;videoReadyPromise=null;videoJoined=false;clearInterval(videoModerationPollTimer);videoModerationPollTimer=null;
  await fetchJson('/api/community/video-call/authorize',{method:'POST',headers:{'Content-Type':'application/json',...(await authHeaders())},body:JSON.stringify({action:'leave'})}).catch(()=>{});
  videoCallScreen?.classList.add('hidden');videoCallScreen?.setAttribute('aria-hidden','true');document.body.classList.remove('video-call-open');
  communityHero?.classList.remove('hidden');$('.room-tabs')?.classList.remove('hidden');$('.content-layout')?.classList.remove('hidden');showTab('general');renderVideoTiles();
}
function startVideoModerationPolling(){clearInterval(videoModerationPollTimer);videoModerationPollTimer=setInterval(async()=>{if(!videoJoined)return;const state=await loadCommunityModeration({silent:true});if(state&&(state.videoChatBanned||!state.canVoice)){await leaveVideoCall();showToast(state.videoChatBanned ? (state.videoChatBanPermanent ? 'تم حظرك من مكالمات الفيديو بشكل دائم.' : `تم حظرك من مكالمات الفيديو إلى تاريخ ${timeOfDate(state.videoChatBanUntil)}.`) : 'تم إخراجك من المكالمة بسبب قيود المجتمع')}} ,15000)}
$('#voiceShortcut')?.addEventListener('click',openVideoCall);
$('#videoClose')?.addEventListener('click',leaveVideoCall);
$('#videoLeave')?.addEventListener('click',leaveVideoCall);
$('#videoMicToggle')?.addEventListener('click',()=>{
  if(!videoLocalStream)return;
  videoMicMuted=!videoMicMuted;
  videoLocalStream.getAudioTracks().forEach(track=>track.enabled=!videoMicMuted);
  updateVideoControls();updateVideoPresence();renderVideoTiles();
});
$('#videoCameraToggle')?.addEventListener('click',()=>{
  if(!videoLocalStream)return;
  videoCameraOff=!videoCameraOff;
  videoLocalStream.getVideoTracks().forEach(track=>track.enabled=!videoCameraOff);
  updateVideoControls();updateVideoPresence();renderVideoTiles();
});
$('#voiceRoomShortcut')?.addEventListener('click',showVoiceHero);
$('#voiceViewParticipants')?.addEventListener('click',()=>setVoiceWorkspaceView('participants'));
$('#voiceViewChat')?.addEventListener('click',()=>setVoiceWorkspaceView('chat'));
$('#voiceLeaveCall')?.addEventListener('click',async()=>{
  await leaveVoiceRoom();showCommunityHero();showTab('general');showToast('غادرت الغرفة الصوتية');
});

const joinVoiceButton = $('#joinVoice');
if(joinVoiceButton){
  joinVoiceButton.addEventListener('click', async () => {
    if(voiceJoined){
      voiceMuted = !voiceMuted;
      voiceLocalStream?.getAudioTracks().forEach(track => {
        track.enabled = !voiceMuted;
      });
      setVoiceButtonState(true);
      showToast(voiceMuted ? 'تم كتم الميكروفون' : 'تم تشغيل الميكروفون');
      return;
    }
    await joinRealVoiceRoom();
  });
}

function openClearCommunityDialog(){
  if(!currentUser){ showToast('سجّل الدخول أولًا'); return; }
  const modal=$('#clearCommunityModal');
  if(!modal) return;
  modal.classList.remove('hidden');
  requestAnimationFrame(()=>{modal.classList.add('is-open');modal.setAttribute('aria-hidden','false');});
}
function closeClearCommunityDialog(){
  const modal=$('#clearCommunityModal'); if(!modal)return;
  modal.classList.remove('is-open'); modal.setAttribute('aria-hidden','true');
  setTimeout(()=>{if(!modal.classList.contains('is-open'))modal.classList.add('hidden');},180);
}
function clearCommunityForMe(){
  if(!currentUser){showToast('سجّل الدخول أولًا');return;}
  try{localStorage.setItem(communityClearKey(),String(Date.now()));}
  catch(_error){showToast('تعذر حفظ الإعداد على هذا الجهاز');return;}
  closeClearCommunityDialog();
  communityMessagesCache=[];
  feed.innerHTML='';
  const notice=document.createElement('article');
  notice.className='community-cleared-note';
  notice.textContent='تم إفراغ المحادثة لديك فقط';
  feed.appendChild(notice);
  updateMessageCount();
  showToast('تم إفراغ المحادثة لديك فقط');
}
$('#moreChatTools')?.addEventListener('click',openClearCommunityDialog);
$('#clearCommunityCancel')?.addEventListener('click',closeClearCommunityDialog);
$('#clearCommunityConfirm')?.addEventListener('click',clearCommunityForMe);
$('#clearCommunityModal')?.addEventListener('click',event=>{if(event.target.id==='clearCommunityModal')closeClearCommunityDialog();});

$('#pinnedMessageBanner')?.addEventListener('click',scrollToPinnedMessage);
$('#messageActionPin')?.addEventListener('click',()=>{const target=messageActionTarget;if(target)togglePinnedMessage(target)});
input.addEventListener('input',updateMentionSuggestions);
input.addEventListener('click',updateMentionSuggestions);
input.addEventListener('keyup',event=>{if(event.key==='Escape')$('#mentionSuggestions')?.classList.add('hidden');else if(!['ArrowLeft','ArrowRight','Enter'].includes(event.key))updateMentionSuggestions()});
document.addEventListener('click',event=>{if(!event.target.closest('.composer-field'))$('#mentionSuggestions')?.classList.add('hidden')});

$('#replyComposerCancel').addEventListener('click',clearReplyTarget);

$('#replyComposerJump').addEventListener('click',() => {
  if(activeReply?.id) scrollToMessage(activeReply.id);
});

$('#messageActionSheet').addEventListener('click',event => {
  if(event.target.id === 'messageActionSheet') closeMessageActionSheet();
});

$('#messageActionCancel').addEventListener('click',closeMessageActionSheet);

$('#messageActionReply').addEventListener('click',() => {
  if(messageActionTarget) setReplyTarget(messageActionTarget);
});

$('#messageActionDelete').addEventListener('click',async () => {
  const target = messageActionTarget;
  if(!target) return;

  const row = feed.querySelector(`[data-id="${CSS.escape(String(target.id))}"]`);
  closeMessageActionSheet();

  if(row) await deleteMessage(target.id,row);
});

$('#messageActionReport').addEventListener('click',() => {
  const target = messageActionTarget;
  closeMessageActionSheet();

  if(!target) return;

  if(!currentUser){
    showToast('يجب تسجيل الدخول لإرسال بلاغ');
    return;
  }

  openReportModal(target);
});


$('#messageReportClose').addEventListener('click',closeReportModal);
$('#messageReportCancel').addEventListener('click',closeReportModal);
$('#messageReportModal').addEventListener('click',event => {
  if(event.target.id === 'messageReportModal') closeReportModal();
});
$('#messageReportForm').addEventListener('submit',event => {
  event.preventDefault();
  submitMessageReport();
});

$('#privateClose').addEventListener('click',closePrivateChat);
$('#privateVideoCallButton').addEventListener('click',startPrivateVideoCall);
$('#privateVoiceCallButton').addEventListener('click',startPrivateVoiceCall);
$('#privateVideoCallScreen').addEventListener('click',()=>{
  const audio=$('#privateVideoRemoteAudio');
  if(audio?.srcObject && audio.paused)audio.play().catch(()=>{});
});
$('#privateMore').addEventListener('click',openPrivateChatSettings);
$('#privateSettingsClose').addEventListener('click',closePrivateChatSettings);
$('#privateSettingsDone').addEventListener('click',closePrivateChatSettings);
$('#privateChatSettings').addEventListener('click',event=>{if(event.target.id==='privateChatSettings')closePrivateChatSettings()});
[
  ['privateSettingShowVoice','showVoiceCall'],
  ['privateSettingShowVideo','showVideoCall'],
  ['privateSettingShowAvatars','showAvatars'],
  ['privateSettingShowTimes','showTimes'],
  ['privateSettingCompact','compactMessages'],
  ['privateSettingConfirmDelete','confirmDelete'],
  ['privateSettingHidePreview','hideInboxPreview']
].forEach(([id,key])=>{
  $('#'+id).addEventListener('change',event=>changePrivateChatSetting(key,event.target.checked));
});
$('#privateSettingBackground').addEventListener('change',event=>changePrivateChatSetting('background',event.target.value));
$('#privateVideoAccept').addEventListener('click',acceptPrivateVideoCall);
$('#privateVideoDecline').addEventListener('click',declinePrivateVideoCall);
$('#privateVideoCancel').addEventListener('click',async()=>{try{await sendPrivateVideoSignal('cancel')}catch(_){}await endPrivateVideoCall(false)});
$('#privateVideoEnd').addEventListener('click',()=>endPrivateVideoCall(true));
$('#privateVideoMicToggle').addEventListener('click',togglePrivateVideoMic);
$('#privateVideoCameraToggle').addEventListener('click',togglePrivateVideoCamera);
$('#privateVideoFlipCamera').addEventListener('click',flipPrivateVideoCamera);
window.addEventListener('pagehide',()=>{
  privateVideoCallLocalStream?.getTracks().forEach(track=>{try{track.stop()}catch(_){}});
  try{privateVideoCallPeerConnection?.close()}catch(_){}
  try{supabaseClient?.removeChannel(privateVideoCallChannel)}catch(_){}
  privateVideoCallChannel=null;
  privateVideoCallReadyPromise=null;
  privateVideoCallChannelConversationId=null;
});
$('#privateChatOverlay').addEventListener('click',event => {
  if(event.target.id === 'privateChatOverlay') closePrivateChat();
});
$('#privateComposer').addEventListener('submit',event => {
  event.preventDefault();
  sendPrivateMessage();
});
$('#privateMessage').addEventListener('keydown',event => {
  if(event.key === 'Enter' && !event.shiftKey){
    event.preventDefault();
    sendPrivateMessage();
  }
});
$('#privateEmoji').addEventListener('click',() => {
  const emojis = ['😊','❤️','🔥','👏','😍','✨','👍'];
  $('#privateMessage').value += emojis[Math.floor(Math.random()*emojis.length)];
  $('#privateMessage').focus();
});
$('#privateAttach').addEventListener('click',() => {
  $('#privateFileInput').click();
});

$('#privateFileInput').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if(!file) return;

  try{
    const attachment = await prepareAttachment(file);
    clearPendingPrivateImage();
    if(attachment.kind === 'image'){
      pendingPrivateImageData = attachment.dataUrl;
      showPendingImage(pendingPrivateImageData,'#privateAttachmentPreview','#privateAttachmentPreviewImage');
    }else{
      pendingPrivateFileData = {
        dataUrl: attachment.dataUrl,
        name: attachment.name,
        mime: attachment.mime,
        size: attachment.size
      };
      showPendingFile(pendingPrivateFileData,'#privateAttachmentPreview');
    }
    showToast('المرفق جاهز للإرسال');
  }catch(error){
    showToast(error.message);
  }
});

$('#privateRemoveAttachment').addEventListener('click',clearPendingPrivateImage);
$('#privateMore').addEventListener('click',() => {
  showToast('خيارات المحادثة الخاصة ستُضاف لاحقًا');
});
$('#privateInboxButton')?.addEventListener('click',showPrivateInbox);

$('#emojiButton').addEventListener('click',() => {
  const emojis = ['😊','❤️','🔥','👏','😍','✨','👍'];
  const emoji = emojis[Math.floor(Math.random()*emojis.length)];
  input.value += emoji;
  input.focus();
});

$('#attachButton').addEventListener('click',() => {
  $('#fileInput').click();
});

$('#fileInput').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if(!file) return;

  try{
    const attachment = await prepareAttachment(file);
    clearPendingImage();
    if(attachment.kind === 'image'){
      pendingImageData = attachment.dataUrl;
      showPendingImage(pendingImageData,'#attachmentPreview','#attachmentPreviewImage');
    }else{
      pendingFileData = {
        dataUrl: attachment.dataUrl,
        name: attachment.name,
        mime: attachment.mime,
        size: attachment.size
      };
      showPendingFile(pendingFileData,'#attachmentPreview');
    }
    showToast('المرفق جاهز للإرسال');
  }catch(error){
    showToast(error.message);
  }
});

$('#removeAttachment').addEventListener('click',clearPendingImage);




(async function(){
  try{
    await initSupabase();
    loadPrivateChatSettings();
    subscribeToPrivateVideoCalls().catch(error=>console.warn('PRIVATE VIDEO INBOX ERROR:',error?.message || error));
    subscribeToMessageInteractions();
    updateProfileCard();
    updateComposerState();
    await Promise.all([
      loadMessages(),
      loadMembers(),
      loadPrivateConversations(),
      loadPinnedMessage()
    ]);
    await processCommunityRoomInviteFromUrl();
    updateProfileCard();
    const requestedMessage = new URLSearchParams(location.search).get('message');
    if(requestedMessage){
      if(!hasMessage(requestedMessage)) await loadMessages();
      setTimeout(()=>scrollToMessage(requestedMessage),180);
    }
  }catch(error){
    updateComposerState();
    showToast(error.message);
  }
})();

document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState === 'visible' && (location.pathname.split('/').pop() || '').toLowerCase() === 'community.html'){
    markCommunitySectionRead();
    refreshMemberFollowStates().catch(()=>{});
  }
});

window.addEventListener('pageshow', () => {
  if((location.pathname.split('/').pop() || '').toLowerCase() === 'community.html') refreshMemberFollowStates().catch(()=>{});
});
window.addEventListener('focus', () => { refreshMemberFollowStates().catch(()=>{}); });

document.addEventListener('keydown',event => {
  if(event.key !== 'Escape') return;

  const privateSettingsModal=$('#privateChatSettings');
  if(privateSettingsModal && !privateSettingsModal.classList.contains('hidden')){closePrivateChatSettings();return;}

  const forumModal = $('.forum-modal.is-open');
  if(forumModal){ forumModalClose(forumModal.id); return; }

  const reportModal = $('#messageReportModal');
  if(reportModal?.classList.contains('is-open')){
    closeReportModal();
    return;
  }

  const sheet = $('#messageActionSheet');
  if(sheet?.classList.contains('is-open')){
    closeMessageActionSheet();
    return;
  }

  if(activeReply){
    clearReplyTarget();
    return;
  }

  if(!$('#privateChatOverlay').classList.contains('hidden')){
    closePrivateChat();
  }
});
