// =======================================
// WallpaperHub — Cinematic Slider v2
// =======================================

const SLIDER_DURATION = 5000;

let sliderIndex = 0;
let sliderTimer = null;
let sliderItems = [];
let sliderTouchStartX = 0;
let sliderTouchStartY = 0;
let sliderTouchActive = false;
let sliderHovering = false;
let sliderBound = false;
let sliderVisible = true;
let sliderPageVisible = !document.hidden;
let sliderReducedMotion = false;


// =======================================
// أدوات مساعدة
// =======================================

function escHtml(value){
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
    }[c]));
}

function sliderImageUrl(value,width=1440){
    const image=String(value || "").trim();
    if(!image) return "/assets/logo/wallpaperhub-w-logo.svg";

    // Preserve local asset paths and non-HTTP browser URLs as before.
    if(/^(data:|blob:|\/\/)/i.test(image) || image.startsWith("/") || image.startsWith("assets/")) return image;
    if(!/^https?:\/\//i.test(image)) return "assets/wallpapers/" + image.replace(/^\/+/, "");

    try{
        const url=new URL(image);
        const host=url.hostname.toLowerCase();
        const signedKeys=["sig","signature","token","expires","x-amz-signature","ik-s","ik-t"];
        if(signedKeys.some(key=>url.searchParams.has(key))) return image;

        if(host==="ik.imagekit.io"){
            if(url.searchParams.has("tr")||url.pathname.includes("/tr:")) return image;
            const parts=url.pathname.split("/").filter(Boolean);
            if(parts.length>=2){
                parts.splice(1,0,"tr:w-"+Math.max(240,Math.min(1600,Number(width)||1440))+",q-78,f-auto");
                url.pathname="/"+parts.join("/");
                return url.href;
            }
        }else if(host==="cdn.dbbyte.com"){
            url.searchParams.set("w",String(Math.max(240,Math.min(1600,Number(width)||1440))));
            url.searchParams.set("f","webp");
            url.searchParams.set("q","78");
            return url.href;
        }
    }catch(_error){}
    return window.WallpaperHubSettings?.optimizeImageUrl(image) || image;
}
// =======================================
// تهيئة السلايدر الرئيسي
// =======================================

function sliderOriginalImageUrl(value){
    const image=String(value || "").trim();
    if(!image) return "/assets/logo/wallpaperhub-w-logo.svg";
    if(
        image.startsWith("http:") ||
        image.startsWith("https:") ||
        image.startsWith("data:") ||
        image.startsWith("blob:") ||
        image.startsWith("//") ||
        image.startsWith("/")
    ) return image;
    if(image.startsWith("assets/")) return image;
    let relative=image;
    while(relative.startsWith("/")) relative=relative.slice(1);
    return "assets/wallpapers/" + relative;
}

function initSlider(data){
    const slider=document.getElementById("sliderContent");
    if(!slider) return;

    // home.js passes an ascending copy; reverse it so the newest image is first.
    sliderItems=(Array.isArray(data)?data:[])
        .slice()
        .reverse()
        .filter(wall=>wall && (wall.image || wall.thumbnail));

    clearInterval(sliderTimer);
    slider.replaceChildren();

    if(!sliderItems.length){
        const empty=document.createElement("div");
        empty.className="slider-empty-state";
        empty.textContent="لا توجد خلفيات متاحة للعرض حالياً.";
        slider.appendChild(empty);
        document.getElementById("miniCards")?.replaceChildren();
        document.getElementById("sliderDots")?.replaceChildren();
        return;
    }

    const fragment=document.createDocumentFragment();

    sliderItems.forEach((wall,index)=>{
        const slide=document.createElement("div");
        slide.className="slide";

        const image=document.createElement("img");
        const primary=sliderImageUrl(wall.image || wall.thumbnail,1080);
        const thumbnail=wall.thumbnail?sliderImageUrl(wall.thumbnail,640):"";
        image.dataset.src=primary;
        if(thumbnail && thumbnail!==primary) image.dataset.fallbackSrc=thumbnail;
        image.alt=String(wall.title || "Wallpaper");
        image.decoding="async";
        image.loading=index===0?"eager":"lazy";
        if(index===0)image.fetchPriority="high";
        image.draggable=false;
        image.addEventListener("error",()=>{
            const fallback=image.dataset.fallbackSrc;
            if(fallback && !image.dataset.fallbackTried){
                image.dataset.fallbackTried="1";
                image.src=fallback;
                delete image.dataset.fallbackSrc;
                return;
            }
            image.onerror=null;
            image.src="/assets/logo/wallpaperhub-w-logo.svg";
        });
        slide.appendChild(image);

        const info=document.createElement("div");
        info.className="slider-info";

        const category=document.createElement("div");
        category.className="slider-category";
        category.textContent=String(wall.category || "");
        info.appendChild(category);

        const title=document.createElement("h2");
        title.className="slider-title";
        title.textContent=String(wall.title || "");
        if(title.textContent) info.appendChild(title);

        const viewButton=document.createElement("button");
        viewButton.type="button";
        viewButton.className="slider-view-button";
        viewButton.textContent="عرض الخلفية";
        viewButton.addEventListener("click",event=>{
            event.preventDefault();
            event.stopPropagation();
            if(wall.id!=null && typeof window.openWallpaper==="function"){
                window.openWallpaper(wall.id);
            }
        });
        info.appendChild(viewButton);
        slide.appendChild(info);
        fragment.appendChild(slide);
    });

    const progress=document.createElement("div");
    progress.className="slider-progress";
    progress.setAttribute("aria-hidden","true");
    progress.appendChild(document.createElement("span"));
    fragment.appendChild(progress);

    const counter=document.createElement("div");
    counter.className="slider-counter";
    counter.setAttribute("aria-label","عدد الخلفيات");
    const current=document.createElement("b");
    current.textContent="01";
    counter.appendChild(current);
    const total=document.createElement("span");
    total.textContent="/ " + String(sliderItems.length).padStart(2,"0");
    counter.appendChild(total);
    fragment.appendChild(counter);

    slider.appendChild(fragment);

    createMiniCards();
    createSliderDots();
    bindSliderArrows();

    if(!sliderBound){
        bindMainSliderSwipe();
        bindHoverPause();
        bindSliderVisibility();
        sliderBound=true;
    }

    showSlider(0,false);
    startAutoSlider(sliderItems.length);
}

// =======================================
// عرض خلفية معينة// =======================================
// عرض خلفية معينة
// =======================================

function showSlider(index, restartTimer = true, direction = 0){

    const slides = document.querySelectorAll("#sliderContent .slide");

    if(!slides.length)
        return;

    const total = slides.length;

    index = ((index % total) + total) % total;

    const previousIndex = sliderIndex;
    sliderIndex = index;
    const dir = direction || (index === previousIndex ? 1 : (index > previousIndex ? 1 : -1));
    document.getElementById("sliderContent")?.style.setProperty("--sl-dir", String(dir));
    if(previousIndex !== index && slides[previousIndex]){
        const leaving = slides[previousIndex];
        leaving.classList.add("leaving");
        setTimeout(()=>leaving.classList.remove("leaving"), 900);
    }

    const activeImage = slides[index]?.querySelector("img[data-src]");
    if(activeImage){
        activeImage.src = activeImage.dataset.src;
        activeImage.removeAttribute("data-src");
    }

    // Preload + pre-decode the next slide so its transition is smooth
    const nextImage = slides[(index + 1) % total]?.querySelector("img");
    if(nextImage){
        if(nextImage.dataset.src){
            nextImage.src = nextImage.dataset.src;
            nextImage.removeAttribute("data-src");
        }
        if(nextImage.decode) nextImage.decode().catch(()=>{});
    }

    slides.forEach((slide, i) => {
        slide.classList.toggle("active", i === index);
    });

    updateSliderDots(index);
    updateMiniCards(index);
    updateCounter(index);
    restartProgress();

    if(restartTimer)
        startAutoSlider(total);
}


// =======================================
// التنقل
// =======================================

function nextSlider(){
    if(!sliderItems.length) return;
    showSlider(sliderIndex + 1, true, 1);
}

function prevSlider(){
    if(!sliderItems.length) return;
    showSlider(sliderIndex - 1, true, -1);
}


// =======================================
// الأسهم
// =======================================

function bindSliderArrows(){

    const prev = document.getElementById("sliderPrev");
    const next = document.getElementById("sliderNext");

    if(prev){
        prev.onclick = (event) => {
            event.preventDefault();
            prevSlider();
        };
    }

    if(next){
        next.onclick = (event) => {
            event.preventDefault();
            nextSlider();
        };
    }
}


// =======================================
// النقاط
// =======================================

function createSliderDots(){

    const dots = document.getElementById("sliderDots");

    if(!dots) return;

    dots.innerHTML = "";

    sliderItems.forEach((wall, index) => {

        const dot = document.createElement("button");

        dot.type = "button";
        dot.className = "slider-dot";
        dot.setAttribute("aria-label", `الانتقال إلى الخلفية ${index + 1}`);

        dot.onclick = () => showSlider(index);

        dots.appendChild(dot);
    });
}

function updateSliderDots(index){

    document.querySelectorAll("#sliderDots .slider-dot").forEach((dot, i) => {
        dot.classList.toggle("active", i === index);
    });
}


// =======================================
// الخلفيات المصغرة
// =======================================

function createMiniCards(){
    const wrap=document.getElementById("miniCards");
    if(!wrap) return;
    wrap.replaceChildren();
    sliderItems.forEach((wall,index)=>{
        const card=document.createElement("button");
        card.type="button";
        card.className="mini-card";
        card.setAttribute("aria-label","الخلفية " + (index+1));
        const image=document.createElement("img");
        image.src=sliderImageUrl(wall.thumbnail || wall.image,360);
        image.alt="";
        image.loading="lazy";
        image.decoding="async";
        image.draggable=false;
        image.onerror=()=>{image.onerror=null;image.src="/assets/logo/wallpaperhub-w-logo.svg";};
        card.appendChild(image);
        card.dataset.title=wall.title || "";
        card.style.setProperty("--i",index);
        card.onclick=()=>showSlider(index);
        wrap.appendChild(card);
    });
}
function updateMiniCards(index){

    const cards = document.querySelectorAll("#miniCards .mini-card");
    const viewport = document.getElementById("miniViewport");

    cards.forEach((card, i) => {
        card.classList.toggle("active", i === index);
    });

    const active = cards[index];

    if(!active || !viewport) return;

    // تمركز البطاقة النشطة داخل الشريط (بدون تحريك الصفحة)
    const target = active.offsetLeft - (viewport.clientWidth - active.offsetWidth) / 2;

    viewport.scrollTo({ left: target, behavior: "smooth" });
}


// =======================================
// العداد وشريط التقدم
// =======================================

function updateCounter(index){

    const el = document.querySelector("#sliderContent .slider-counter b");

    if(el)
        el.textContent = String(index + 1).padStart(2, "0");
}

function restartProgress(){

    const bar = document.querySelector("#sliderContent .slider-progress");

    if(!bar) return;

    bar.classList.remove("run", "paused");
    void bar.offsetWidth; // إعادة تشغيل الأنيميشن
    bar.classList.add("run");

    if(sliderHovering)
        bar.classList.add("paused");
}


// =======================================
// إيقاف مؤقت عند مرور الماوس
// =======================================

function bindHoverPause(){
    const frame=document.querySelector(".slider-frame");
    if(!frame) return;
    frame.addEventListener("mouseenter",()=>{
        sliderHovering=true;
        clearInterval(sliderTimer);
        document.querySelector("#sliderContent .slider-progress")?.classList.add("paused");
    });
    frame.addEventListener("mouseleave",()=>{
        sliderHovering=false;
        restartProgress();
        startAutoSlider(sliderItems.length);
    });
}

function bindSliderVisibility(){
    const frame=document.querySelector(".slider-frame");
    const motionQuery=window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    sliderReducedMotion=Boolean(motionQuery && motionQuery.matches);
    if(frame && "IntersectionObserver" in window){
        const observer=new IntersectionObserver(entries=>{
            sliderVisible=Boolean(entries[0] && entries[0].isIntersecting);
            if(sliderVisible) startAutoSlider(sliderItems.length);
            else clearInterval(sliderTimer);
        },{threshold:0.15});
        observer.observe(frame);
    }
    document.addEventListener("visibilitychange",()=>{
        sliderPageVisible=!document.hidden;
        if(sliderPageVisible) startAutoSlider(sliderItems.length);
        else clearInterval(sliderTimer);
    });
    if(motionQuery){
        const updateMotion=event=>{
            sliderReducedMotion=Boolean(event.matches);
            if(sliderReducedMotion) clearInterval(sliderTimer);
            else startAutoSlider(sliderItems.length);
        };
        if(motionQuery.addEventListener) motionQuery.addEventListener("change",updateMotion);
        else if(motionQuery.addListener) motionQuery.addListener(updateMotion);
    }
}

// =======================================
// سحب السلايدر (موبايل)// =======================================
// سحب السلايدر (موبايل)
// =======================================

function bindMainSliderSwipe(){

    const slider = document.getElementById("sliderContent");

    if(!slider) return;

    slider.addEventListener("touchstart", (event) => {

        if(!event.touches || !event.touches.length)
            return;

        sliderTouchStartX = event.touches[0].clientX;
        sliderTouchStartY = event.touches[0].clientY;
        sliderTouchActive = true;

    }, { passive: true });

    slider.addEventListener("touchend", (event) => {

        if(!sliderTouchActive || !event.changedTouches || !event.changedTouches.length)
            return;

        sliderTouchActive = false;

        const deltaX = event.changedTouches[0].clientX - sliderTouchStartX;
        const deltaY = event.changedTouches[0].clientY - sliderTouchStartY;

        // نتجاهل السحب العمودي والسحب القصير
        if(Math.abs(deltaX) < 45 || Math.abs(deltaX) <= Math.abs(deltaY))
            return;

        if(deltaX < 0)
            nextSlider();
        else
            prevSlider();

    }, { passive: true });
}


// =======================================
// التشغيل التلقائي
// =======================================

function startAutoSlider(length){
    clearInterval(sliderTimer);
    if(!length || length<2 || sliderHovering || !sliderVisible || !sliderPageVisible || sliderReducedMotion) return;
    sliderTimer=window.setInterval(()=>nextSlider(),SLIDER_DURATION);
}
