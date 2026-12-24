const root=document.querySelector('.tour'), track=document.querySelector('.tour-track'), stage=document.querySelector('.tour-stage');
const scenes=[
['A page for today.','Open the journal, write a thought and let autosave take care of the rest. A little space to reflect, every day.','Writing workspace'],
['Find a thought.','Use tags, text search and date filters to bring past thoughts back into view.','Tags and search'],
['See your year in words.','The activity calendar shows your writing days, word totals and streaks. Choose a day to revisit an entry.','Writing activity'],
['A quieter evening.','Switch to a soothing dark theme. Daybook remembers your choice.','Dark theme'],
['Two devices. One journal.','Pair your Windows PC with your Android phone for optional direct Bluetooth sync while both apps are open. Your notes stay local.','Bluetooth sync illustration']
];
const buttons=[...root.querySelectorAll('.tour-button')], shots=[...root.querySelectorAll('.tour-shot')];
const desktop=matchMedia('(min-width:1000px) and (min-height:680px) and (prefers-reduced-motion:no-preference)');
let active=0, pending=false, manualUntil=0;
root.classList.add('enhanced');
function show(n){n=Math.min(scenes.length-1,Math.max(0,n));active=n;const [heading,description,label]=scenes[n];root.querySelector('#tour-count').textContent=String(n+1).padStart(2,'0')+' / 05';root.querySelector('#tour-heading').textContent=heading;root.querySelector('#tour-description').textContent=description;root.querySelector('#tour-caption').textContent='Daybook / '+label+' / Sample journal';root.querySelector('.tour-progress div').style.width=((n+1)*20)+'%';buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===n)));shots.forEach((s,i)=>{s.classList.toggle('active',i===n);s.setAttribute('aria-hidden',String(i!==n))});root.querySelector('.tour-screen').dataset.scene=String(n)}
function update(){pending=false;const r=track.getBoundingClientRect();root.classList.toggle('in-view',r.top<innerHeight*.7&&r.bottom>0);if(!desktop.matches||Date.now()<manualUntil)return;const distance=Math.max(0,track.offsetHeight-stage.offsetHeight);if(distance<=0)return;const n=Math.round(Math.max(0,Math.min(1,(parseFloat(getComputedStyle(stage).top)-r.top)/distance))*(scenes.length-1));if(n!==active)show(n)}
function schedule(){if(!pending){pending=true;requestAnimationFrame(update)}}
function choose(n){show(n);if(desktop.matches){manualUntil=Date.now()+650;const top=track.getBoundingClientRect().top+scrollY-parseFloat(getComputedStyle(stage).top)+(track.offsetHeight-stage.offsetHeight)*n/(scenes.length-1);window.scrollTo({top,behavior:'smooth'});setTimeout(schedule,680)}}
buttons.forEach((b,i)=>{b.addEventListener('click',()=>choose(i));b.addEventListener('keydown',e=>{let j;if(e.key==='ArrowRight'||e.key==='ArrowDown')j=(i+1)%buttons.length;else if(e.key==='ArrowLeft'||e.key==='ArrowUp')j=(i+buttons.length-1)%buttons.length;else if(e.key==='Home')j=0;else if(e.key==='End')j=buttons.length-1;else return;e.preventDefault();buttons[j].focus({preventScroll:true});choose(j)})});
window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);desktop.addEventListener('change',schedule);show(0);schedule();