(() => {
  "use strict";
  if (window.__wallpaperHubAnalyticsStarted || window.location.pathname.startsWith("/admin/")) return;
  window.__wallpaperHubAnalyticsStarted = true;

  function getOrCreate(storage,key,prefix){
    let value=String(storage.getItem(key)||"").trim();
    if(!value){
      value=window.crypto?.randomUUID?window.crypto.randomUUID():prefix+"-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
      storage.setItem(key,value);
    }
    return value;
  }
  let visitorKey,sessionKey;
  try{visitorKey=getOrCreate(window.localStorage,"wh_wallpaper_view_key","whv");}
  catch(_error){visitorKey="whv-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);}
  try{sessionKey=getOrCreate(window.sessionStorage,"wh_analytics_session_key","whs");}
  catch(_error){sessionKey="whs-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);}
  let tokenPromise=null;
  async function accessToken(){
    if(!tokenPromise){
      tokenPromise=import("/supabase.js")
        .then(({supabase})=>supabase.auth.getSession())
        .then(result=>result?.data?.session?.access_token||"")
        .catch(()=> "");
    }
    return tokenPromise;
  }
  async function request(path,body){
    const headers={"Content-Type":"application/json","X-WH-Visitor-Key":visitorKey,"X-WH-Session-Key":sessionKey};
    const token=await accessToken();
    if(token)headers.Authorization="Bearer "+token;
    try{
      await fetch(path,{method:"POST",headers,body:JSON.stringify(body),cache:"no-store",keepalive:true});
    }catch(_error){}
  }
  function send(eventType,details={}){
    request("/api/analytics/event",{
      eventType,pagePath:window.location.pathname.slice(0,240),
      category:details.category||undefined,searchTerm:details.searchTerm||undefined
    });
  }
  function trackFavorite(wallpaperId){
    const id=Number(wallpaperId);
    if(Number.isSafeInteger(id)&&id>0)request("/api/analytics/favorite",{wallpaperId:id});
  }
  function trackDownload(wallpaperId){
    const id=Number(wallpaperId);
    if(Number.isSafeInteger(id)&&id>0)request("/api/analytics/download",{wallpaperId:id});
  }
  window.WallpaperHubAnalytics=window.WallpaperHubAnalytics||{};
  window.WallpaperHubAnalytics.trackFavorite=trackFavorite;
  window.WallpaperHubAnalytics.trackDownload=trackDownload;
  send("page_view");

  document.addEventListener("click",event=>{
    const target=event.target?.closest?.("[data-category],[data-cat],[data-category-id]");
    if(target){
      const category=String(target.dataset.category||target.dataset.cat||target.dataset.categoryId||"").trim();
      if(category&&category.toLowerCase()!=="all")send("category_view",{category});
    }
  },{passive:true});

  let searchTimer=0;
  const lastSearch=new WeakMap();
  document.addEventListener("input",event=>{
    const target=event.target;
    if(!(target instanceof HTMLInputElement)||["password","email","tel"].includes(target.type))return;
    const signature=[target.type,target.id,target.name,target.placeholder].join(" ");
    if(target.type!=="search"&&!/search|بحث/i.test(signature))return;
    const value=String(target.value||"").trim();
    if(value.length<2||lastSearch.get(target)===value)return;
    window.clearTimeout(searchTimer);
    searchTimer=window.setTimeout(()=>{
      lastSearch.set(target,value);
      send("search",{searchTerm:value});
    },1100);
  },{passive:true});
  document.addEventListener("keydown",event=>{
    const target=event.target;
    if(event.key!=="Enter"||!(target instanceof HTMLInputElement))return;
    const signature=[target.type,target.id,target.name,target.placeholder].join(" ");
    if(target.type!=="search"&&!/search|بحث/i.test(signature))return;
    const value=String(target.value||"").trim();
    if(value.length>=2&&lastSearch.get(target)!==value){
      window.clearTimeout(searchTimer);
      lastSearch.set(target,value);
      send("search",{searchTerm:value});
    }
  });
})();
