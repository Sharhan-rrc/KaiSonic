import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa'];
function silence(){const b=Buffer.alloc(44+16000*2*90);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b}
async function seed(page:any){await page.goto('/');await page.locator('input[type=file]').setInputFiles(['Alpha','Bravo','Charlie'].map(name=>({name:name+'.wav',mimeType:'audio/wav',buffer:silence()})))}
async function nav(page:any,name:string){await page.getByRole('navigation').getByRole('button',{name,exact:true}).click()}

test('navigation keeps search results and restores each page position',async({page})=>{
 await seed(page);await nav(page,'Discover');
 await page.getByRole('textbox',{name:'Search music or paste a link'}).fill('Alpha');await page.getByRole('button',{name:'Search',exact:true}).click();
 await expect(page.getByRole('region',{name:'Local matches'}).getByRole('button',{name:'Play Alpha',exact:true})).toBeVisible();
 await nav(page,'Settings');await page.locator('main').evaluate(el=>el.scrollTop=el.scrollHeight);const scroll=await page.locator('main').evaluate(el=>el.scrollTop);expect(scroll).toBeGreaterThan(0);
 await nav(page,'Themes');expect(await page.locator('main').evaluate(el=>el.scrollTop)).toBe(0);
 await nav(page,'Settings');expect(Math.abs(await page.locator('main').evaluate(el=>el.scrollTop)-scroll)).toBeLessThan(2);
 await nav(page,'Discover');await expect(page.getByRole('textbox',{name:'Search music or paste a link'})).toHaveValue('Alpha');await expect(page.getByRole('button',{name:'Play Alpha',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Clear search',exact:true}).click();await expect(page.getByRole('textbox',{name:'Search music or paste a link'})).toHaveValue('');
});

test('playlist empty states, bulk add, rename, duplicate and delete undo are clear',async({page})=>{
 await seed(page);await page.getByLabel('New playlist').fill('Evening');await page.getByRole('button',{name:'Create playlist'}).click();
 await expect(page.getByRole('heading',{name:'Evening (0)',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'This playlist is empty'})).toBeVisible();
 const addSongs=page.getByRole('button',{name:'Add songs',exact:true});await expect(addSongs).toBeInViewport({ratio:1});await addSongs.click();await page.getByRole('checkbox',{name:'Select Alpha',exact:true}).check();
 await page.getByLabel('Add selected to playlist',{exact:true}).selectOption({label:'Evening'});
 await page.getByLabel('Library view').selectOption({label:'Evening'});await expect(page.getByRole('heading',{name:'Evening (1)',exact:true})).toBeVisible();
 await page.locator('.playlist-options summary').click();await page.getByLabel('Rename playlist',{exact:true}).fill('Study');await page.getByRole('button',{name:'Rename playlist',exact:true}).click();await expect(page.getByRole('heading',{name:'Study (1)',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Duplicate playlist',exact:true}).click();await expect(page.getByRole('heading',{name:'Study (copy) (1)',exact:true})).toBeVisible();
 await page.locator('.playlist-options summary').click();await page.getByRole('button',{name:'Delete playlist',exact:true}).click();await page.getByRole('button',{name:'Keep playlist',exact:true}).click();await expect(page.getByRole('heading',{name:'Study (copy) (1)',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Delete playlist',exact:true}).click();await page.getByRole('button',{name:'Confirm delete playlist',exact:true}).click();await page.getByRole('button',{name:'Undo playlist deletion',exact:true}).click();await expect(page.getByRole('heading',{name:'Study (copy) (1)',exact:true})).toBeVisible();
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
 await page.reload();await nav(page,'My Music');await page.getByLabel('Library view').selectOption({label:'Study (copy)'});await expect(page.getByRole('heading',{name:'Study (copy) (0)',exact:true})).toBeVisible(); // Browser blobs are session-only; playlist references remain saved.
});

test('queue editing does not change the library or interrupt the current track',async({page})=>{
 await seed(page);await page.getByRole('button',{name:/Open Now Playing/}).click();await expect(page.getByRole('heading',{name:'Up next (0)',exact:true})).toBeVisible();
 await nav(page,'My Music');await page.getByRole('button',{name:'Play Alpha Local audio',exact:true}).click();await page.getByRole('button',{name:'Pause',exact:true}).click();await page.getByRole('button',{name:/Open Now Playing/}).click();
 await expect(page.getByRole('heading',{name:'Up next (2)',exact:true})).toBeVisible();await page.getByRole('button',{name:'Remove queued Charlie',exact:true}).click();await expect(page.getByRole('heading',{name:'Up next (1)',exact:true})).toBeVisible();await page.getByRole('button',{name:'Clear upcoming',exact:true}).click();
 await nav(page,'My Music');await page.getByLabel('More actions for Charlie',{exact:true}).click();await page.locator('li').filter({has:page.getByRole('button',{name:'Play Charlie Local audio',exact:true})}).getByRole('button',{name:'Add to queue',exact:true}).click();
 await page.getByLabel('More actions for Bravo',{exact:true}).click();await page.locator('li').filter({has:page.getByRole('button',{name:'Play Bravo Local audio',exact:true})}).getByRole('button',{name:'Play next',exact:true}).click();
 await page.getByRole('button',{name:/Open Now Playing/}).click();await expect(page.getByRole('heading',{name:'Up next (2)',exact:true})).toBeVisible();await page.getByRole('button',{name:'Move down queued Bravo',exact:true}).click();await expect(page.locator('.queue-list li').first()).toContainText('Charlie');
 await page.getByRole('button',{name:'Clear upcoming',exact:true}).click();await expect(page.getByRole('button',{name:/Open Now Playing Alpha/})).toBeVisible();await nav(page,'My Music');await expect(page.getByRole('heading',{name:'My collection (3)',exact:true})).toBeVisible();
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
});

test('Home playlist pin is icon-only and remembers its state',async({page})=>{
 await seed(page);
 await page.getByLabel('New playlist').fill('Evening');
 await page.getByRole('button',{name:'Create playlist'}).click();
 await nav(page,'Home');
 const pin=page.getByRole('button',{name:'Pin Evening',exact:true});
 await expect(pin).toHaveText('');
 await expect(pin.locator('svg')).toHaveAttribute('fill','none');
 await pin.press('Enter');
 const unpin=page.getByRole('button',{name:'Unpin Evening',exact:true});
 await expect(unpin).toHaveAttribute('aria-pressed','true');
 await page.reload();
 await expect(unpin.locator('svg')).toHaveAttribute('fill','currentColor');
 await unpin.click();
 await expect(pin).toHaveAttribute('aria-pressed','false');
});

test('Home leads with playable songs before empty sections',async({page})=>{
 await seed(page);await nav(page,'Home');
 await expect(page.locator('.home-section').first()).toHaveAttribute('aria-label','Recommended for you');
 await expect(page.getByRole('button',{name:'Play Alpha',exact:true})).toBeInViewport();
});
test('Changing source clears incompatible filters and local searches can follow immediately',async({page})=>{
 await seed(page);await nav(page,'Discover');
 await page.getByLabel('Show results').selectOption('stations');
 await page.getByRole('button',{name:/My Music Your local/}).click();
 const field=page.getByRole('textbox',{name:'Search music or paste a link'});
 for(const name of ['Alpha','Bravo']){
  await field.fill(name);await field.press('Enter');
  await expect(page.getByRole('button',{name:'Play '+name,exact:true})).toBeVisible();
 }
 await page.getByRole('button',{name:'Clear search',exact:true}).click();
 await expect(field).toBeFocused();
});
test('Track menu stays inside the scroll area and closes by keyboard and outside click',async({page})=>{
 await page.setViewportSize({width:790,height:580});
 await seed(page);
 const trigger=page.getByLabel('More actions for Charlie',{exact:true});
 await trigger.scrollIntoViewIfNeeded();
 await trigger.press('Enter');
 const panel=page.locator('.track-menu[open]>div');
 await expect(panel).toBeVisible();
 await expect.poll(()=>panel.evaluate(el=>{
  const rect=el.getBoundingClientRect(),main=el.closest('main')!.getBoundingClientRect();
  return rect.bottom<=main.bottom && rect.top>=main.top && rect.height>60;
 })).toBe(true);
 await trigger.press('Tab');await page.keyboard.press('Escape');
 await expect(panel).toHaveCount(0);await expect(trigger).toBeFocused();
 await trigger.click();await page.getByRole('heading',{name:'My collection',exact:false}).click();
 await expect(panel).toHaveCount(0);
});

test('Welcome is optional, remembered, and yields to imported music',async({page})=>{
 await page.setViewportSize({width:790,height:580});
 await page.goto('/');
 const welcome=page.getByRole('region',{name:'Welcome to KaiSonic'});
 await expect(welcome).toBeVisible();
 await expect(welcome.getByRole('button',{name:'Choose audio files'})).toBeInViewport();
 await welcome.getByRole('button',{name:'Dismiss welcome'}).click();
 await page.reload();
 await expect(welcome).toHaveCount(0);
 await nav(page,'Settings');await page.getByRole('button',{name:'Show welcome'}).click();
 await welcome.getByRole('button',{name:/Explore Discover/}).click();
 await expect(page.getByRole('heading',{name:'Discover',exact:true})).toBeVisible();
 await nav(page,'Home');
 const dialog=page.waitForEvent('filechooser');
 await welcome.getByRole('button',{name:'Choose audio files'}).click();
 await (await dialog).setFiles({name:'Hello.wav',mimeType:'audio/wav',buffer:silence()});
 await expect(page.getByRole('heading',{name:'My Music',exact:true})).toBeVisible();
 await nav(page,'Home');await expect(welcome).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Play Hello',exact:true})).toBeVisible();
});
