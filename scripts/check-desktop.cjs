// Run desktop checks serially. WebView2 and Playwright need stable frontend assets.
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
if(process.platform!=='win32'||!process.env.npm_execpath){
 throw Error('Run npm run check:desktop on Windows');
}
const tasks=['test','test:native','desktop:build','test:a11y','test:migration','test:compact',
 'test:discovery','test:sync','test:detect','test:formats','test:providers','test:listening','test:usability',
 'test:home-art','test:theme-players','test:corners','test:scale','benchmark:detect','desktop:release','test:portable'];
const failed=[];
for(const task of tasks){
 console.log('\nKaiSonic • '+task);
 const result=spawnSync(process.execPath,[process.env.npm_execpath,'run',task],{
  cwd:root,stdio:'inherit',
  env:{...process.env,KAISONIC_TEST_DIST:'1',KAISONIC_BROWSER_CHANNEL:process.env.KAISONIC_BROWSER_CHANNEL||'msedge'}
 });
 if(result.error)throw result.error;
 if(result.status!==0){
  failed.push(task);
  if(result.signal||task==='desktop:build'||task==='desktop:release')break;
 }
}
if(failed.length){console.error('Failed checks',failed);process.exitCode=1}
else console.log('Desktop checks passed. Manual device and signing checks remain separate.');
