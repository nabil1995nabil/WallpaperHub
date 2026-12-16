import { supabase } from "./supabase.js";

(() => {
  const SECTION_API = "/api/section-badges";
  const ALLOWED_TONES = new Set(["blue","green","yellow"]);
  let refreshSequence = 0;
  let refreshTimer = null;

  function sectionForPath(){
    const file=(location.pathname.split("/").pop()||"").toLowerCase();
    if(["notice.html","notice","notifications.html","notifications"].includes(file)) return "notice";
    if(["community.html","community"].includes(file)) return "community";
    if(["community-appeal.html","community-appeal","contact.html","contact"].includes(file)) return "contact";
    return "";
  }

  async function getSession(){
    const {data,error}=await supabase.auth.getSession();
    if(error) throw error;
    return data?.session||null;
  }

  function setDot(element,visible,tone){
    if(!element) return;
    element.classList.toggle("has-unread",Boolean(visible));
    const dot=element.querySelector?.(".section-unread-dot");
    if(dot){
      if(ALLOWED_TONES.has(String(tone||""))) dot.dataset.tone=String(tone);
      else dot.removeAttribute("data-tone");
    }
  }

  function addDot(link){
    if(link&&!link.querySelector(".section-unread-dot")){
      const dot=document.createElement("span");
      dot.className="section-unread-dot";
      dot.setAttribute("aria-hidden","true");
      link.appendChild(dot);
    }
  }

  function updateBadges(counts){
    const notice=Number(counts?.notice||0)>0;
    const community=Number(counts?.community||0)>0;
    const contact=Number(counts?.contact||0)>0;
    const menuBtn=document.getElementById("menuBtn");
    setDot(menuBtn,notice||community||contact);
    menuBtn?.querySelectorAll(".menu-unread-dot").forEach(dot=>dot.remove());

    document.querySelectorAll("[data-badge-section]").forEach(link=>{
      const section=String(link.dataset.badgeSection||"");
      addDot(link);
      const visible=section==="notice"?notice:section==="community"?community:section==="contact"?contact:false;
      setDot(link,visible,section==="contact"?counts?.contactColor:"");
    });
  }

  async function loadBadges(){
    const requestId=++refreshSequence;
    try{
      const session=await getSession();
      if(requestId!==refreshSequence) return;
      if(!session?.access_token){updateBadges({});return;}
      const response=await fetch(SECTION_API,{
        cache:"no-store",
        headers:{Authorization:"Bearer "+session.access_token}
      });
      if(requestId!==refreshSequence) return;
      if(response.status===401){updateBadges({});return;}
      if(!response.ok) throw new Error("BADGE_API_"+response.status);
      const data=await response.json();
      if(requestId===refreshSequence) updateBadges(data?.counts||{});
    }catch(error){
      if(requestId===refreshSequence) console.warn("SECTION BADGES:",error?.message||error);
    }
  }

  async function markSectionVisited(section){
    if(!["notice","community","contact"].includes(section)) return false;
    try{
      const session=await getSession();
      if(!session?.access_token) return false;
      const response=await fetch(`${SECTION_API}/${encodeURIComponent(section)}/read`,{
        method:"PATCH",
        cache:"no-store",
        headers:{Authorization:`Bearer ${session.access_token}`}
      });
      if(!response.ok) throw new Error("MARK_SECTION_"+response.status);
      document.dispatchEvent(new CustomEvent("wallpaperhub:section-read",{detail:{section}}));
      window.dispatchEvent(new CustomEvent("wallpaperhub:notifications-updated"));
      await loadBadges();
      return true;
    }catch(error){
      console.warn("MARK SECTION VISITED:",error?.message||error);
      return false;
    }
  }

  function bootFallback(){
    const section=sectionForPath();
    if(section) void markSectionVisited(section);
    void loadBadges();

    window.addEventListener("focus",loadBadges);
    document.addEventListener("visibilitychange",()=>{if(!document.hidden) void loadBadges();});
    window.addEventListener("wallpaperhub:notifications-updated",loadBadges);
    window.addEventListener("wallpaperhub:section-read",loadBadges);
    window.addEventListener("storage",event=>{
      if(event.key&&event.key.startsWith("sb-")) void loadBadges();
    });

    if(refreshTimer) clearInterval(refreshTimer);
    refreshTimer=setInterval(()=>{if(!document.hidden) void loadBadges();},30000);

    document.addEventListener("click",async event=>{
      const link=event.target.closest?.('.drawer-menu a[data-badge-section]');
      if(!link) return;
      const targetSection=String(link.dataset.badgeSection||"");
      if(!["notice","community","contact"].includes(targetSection)) return;
      event.preventDefault();
      const href=link.getAttribute("href");
      await markSectionVisited(targetSection);
      if(href&&href!=="#") window.location.href=href;
    });

    const observeDrawer=new MutationObserver(()=>{
      if(document.querySelector(".drawer-menu")){
        void loadBadges();
        observeDrawer.disconnect();
      }
    });
    if(!document.querySelector(".drawer-menu")){
      observeDrawer.observe(document.documentElement,{childList:true,subtree:true});
    }
  }

  function connectToSidebarController(){
    const refresh=window.refreshWallpaperHubSectionBadges;
    if(typeof refresh!=="function") return false;
    // sidebar.js owns the only polling/listener loop for pages with a drawer.
    // This module becomes a passive bridge, never a second competing poller.
    refresh();
    return true;
  }

  function boot(){
    if(connectToSidebarController()) return;

    // The sidebar HTML is fetched asynchronously on the home/layout pages.
    // Wait for its explicit ready/failure signal before choosing one controller.
    if(document.getElementById("sidebar-container")){
      let fallbackStarted=false;
      const startFallback=()=>{
        if(connectToSidebarController()) return;
        if(fallbackStarted) return;
        fallbackStarted=true;
        bootFallback();
      };
      window.addEventListener("wallpaperhub:sidebar-ready",startFallback,{once:true});
      window.addEventListener("wallpaperhub:sidebar-load-failed",startFallback,{once:true});
      // Handle a sidebar that finished loading before this module subscribed.
      if(document.querySelector(".drawer-menu")) startFallback();
      return;
    }

    bootFallback();
  }

  if(document.readyState==="loading"){
    document.addEventListener("DOMContentLoaded",boot,{once:true});
  }else{
    boot();
  }
})();
