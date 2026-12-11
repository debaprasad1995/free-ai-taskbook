import fs from 'node:fs';
const tools=JSON.parse(fs.readFileSync('data/tools.json','utf8'));
const apis=JSON.parse(fs.readFileSync('data/apis.json','utf8'));
const videos=JSON.parse(fs.readFileSync('data/youtube-courses.json','utf8'));
const sources=JSON.parse(fs.readFileSync('data/job-sources.json','utf8'));
const today=new Date().toISOString().slice(0,10);
const day=Math.floor(Date.now()/86400000);
const pick=(rows,n)=>Array.from({length:Math.min(rows.length,n)},(_,i)=>rows[(day*n+i)%rows.length]);
const candidates=[
 ...pick(tools,8).map(x=>({kind:'AI tool',name:x.name,url:x.pricingUrl})),
 ...pick(apis,8).map(x=>({kind:'API',name:x.name,url:x.pricingUrl})),
 ...pick(videos,8).map(x=>({kind:'Video',name:x.title,url:'https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v='+x.id+'&format=json'}))
];
async function statusOf(item){
 try{
  const response=await fetch(item.url,{headers:{'User-Agent':'FreeAITaskbook-directory-audit/1.0'},signal:AbortSignal.timeout(9000),redirect:'follow'});
  await response.body?.cancel();
  return {kind:item.kind,name:item.name,url:item.url,code:response.status,status:response.ok?'reachable':response.status===403||response.status===429?'access restricted; manual check':'review required'};
 }catch{return {kind:item.kind,name:item.name,url:item.url,code:'-',status:'request unavailable; manual check'};}
}
const tested=[];
for(const c of candidates)tested.push(await statusOf(c));
let discoveries=[];
try{
 const r=await fetch('https://api.github.com/search/repositories?q=topic%3Aai-agents+stars%3A%3E100&sort=updated&per_page=12',{headers:{Accept:'application/vnd.github+json',...(process.env.GH_TOKEN?{Authorization:'Bearer '+process.env.GH_TOKEN}:{})},signal:AbortSignal.timeout(15000)});
 if(r.ok){const json=await r.json();discoveries=(json.items||[]).filter(x=>!x.archived).slice(0,7).map(x=>({name:x.full_name,url:x.html_url}));}
}catch{}

// Public APIs is a discovery index, not proof of free access or provider licensing.
const publicApiSource='https://github.com/public-apis/public-apis';
let publicApiLeads=[], publicApiCount=0, publicApiNote='Source unavailable; retry on next review.';
const normalizedName=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const normalizedUrl=s=>{try{const u=new URL(s);return u.hostname.toLowerCase().replace(/^www\./,'')+u.pathname.replace(/\/+$/,'').toLowerCase();}catch{return '';}};
try{
 const response=await fetch('https://raw.githubusercontent.com/public-apis/public-apis/master/README.md',{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'FreeAITaskbook-directory-audit/1.0'}});
 if(!response.ok)throw new Error('HTTP '+response.status);
 const source=await response.text();
 const names=new Set(apis.map(x=>normalizedName(x.name)));
 const urls=new Set(apis.flatMap(x=>[x.docsUrl,x.pricingUrl,x.keyUrl]).map(normalizedUrl).filter(Boolean));
 const candidates=[];
 let category='';
 for(const line of source.split(/\r?\n/)){
  if(/^###\s+/.test(line))category=line.replace(/^###\s+/,'').trim();
  const cells=line.trim().split('|').slice(1,-1).map(x=>x.trim());
  if(cells.length!==5)continue;
  const match=cells[0].match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i);
  if(!match||!['Yes','No'].includes(cells[3])||!category)continue;
  const [,name,url]=match;
  const key=normalizedName(name), urlKey=normalizedUrl(url);
  if(!key||!urlKey||names.has(key)||urls.has(urlKey))continue;
  names.add(key);urls.add(urlKey);
  candidates.push({name,url,category,auth:cells[2],https:cells[3],cors:cells[4]});
 }
 publicApiCount=candidates.length;
 const preferred=candidates.filter(x=>x.auth==='No'&&x.https==='Yes');
 const other=candidates.filter(x=>x.auth!=='No'&&x.https==='Yes');
 publicApiLeads=[...pick(preferred,15),...pick(other,5)];
 publicApiNote=publicApiCount?'Unverified candidates after catalog and source deduplication: '+publicApiCount+'. Rotating review batch: '+publicApiLeads.length+'.':'No candidates parsed; check upstream format or catalog coverage.';
}catch(e){publicApiNote='Public APIs discovery unavailable: '+String(e.message).slice(0,120);}
const plainApiText=s=>String(s).replace(/[^a-zA-Z0-9 ._:/+-]/g,' ').trim().slice(0,120);

const officialSources=sources.filter(x=>x.type==='government').slice(0,15);
const discoveryLinks=[
 ['FreeJobAlert — Latest Notifications','https://www.freejobalert.com/latest-notifications/'],
 ['FreeJobAlert — Railways','https://www.freejobalert.com/RAILWAY-JOBS/'],
 ['RRB Official Recruitment','https://rrb.indianrailways.gov.in/'],
 ['RRB CEN Notices','https://www.rrbcdg.gov.in/employment-notices.php'],
 ['WBPSC Official Announcements','https://psc.wb.gov.in/notification_announcement.jsp']
];
const safe=s=>String(s).replaceAll('|','/').replace(/[\r\n]/g,' ');
const rows=tested.map(x=>'| '+[safe(x.kind),safe(x.name),x.code,safe(x.status)].join(' | ')+' |').join('\n');
const markdown=[
 '# Daily resource and vacancy review — '+today,
 '',
 '**Review-only discovery. Do not treat aggregator snippets as official vacancies or automatically publish unverified free-tier claims.**',
 '',
 '## AI tools, APIs and videos — rotating link audit',
 '',
 '| Type | Resource | HTTP | Assessment |','|---|---|---:|---|',rows,
 '',
 'A reachable page does not prove its free pricing, current quota, safety or course accuracy. Review provider details before publishing.',
 '',
 '## Candidate AI projects (unverified)',
 discoveries.length?discoveries.map(x=>'- ['+safe(x.name)+']('+x.url+') — verify official pricing, license and relevance.').join('\n'):'- No GitHub discovery results returned.',
 '',
 '## Public APIs — review-only discovery',
 '- Source: '+publicApiSource,
 '- '+publicApiNote,
 '- Authentication and HTTPS below are upstream claims, not independent verification.',
 publicApiLeads.map(x=>'- '+plainApiText(x.name)+' — '+plainApiText(x.category)+' — Auth: '+plainApiText(x.auth)+' — HTTPS: '+plainApiText(x.https)+' — <'+encodeURI(x.url).replaceAll('<','%3C').replaceAll('>','%3E')+'>').join('\n'),
 '- Verify official pricing, quotas, terms, safety and availability before adding to data/apis.json. Never send credentials or automatically call candidate APIs.',
 '',
 '## Government recruitment discovery (verification required)',
 discoveryLinks.map(x=>'- ['+x[0]+']('+x[1]+')').join('\n'),
 '',
 '## Official government sources already in the directory',
 officialSources.map(x=>'- ['+safe(x.name)+']('+x.url+')').join('\n'),
 '',
 '## Publishing checklist',
 '- [ ] Check exact original recruiting authority notice PDF and corrections.',
 '- [ ] Confirm title, category, application URL, eligibility and India-local deadline.',
 '- [ ] Deduplicate by recruiter and notification/external ID.',
 '- [ ] Add verified government vacancy via admin review; never scrape restricted job portals.',
 '- [ ] Validate any candidate AI/API free plan and licensing on official provider pages.',
 '- [ ] Verify new YouTube video subject, channel and embed availability before adding to Learning Hub.',
 '',
 'Approved Greenhouse feeds sync independently when GitHub board IDs and Supabase server credentials are configured.',
 ''
].join('\n');
fs.mkdirSync('/tmp/freeaitaskbook',{recursive:true});
fs.writeFileSync('/tmp/freeaitaskbook/daily-review.md',markdown);
console.log('Daily review prepared for '+today+': '+tested.length+' checks, '+discoveries.length+' unverified discoveries.');