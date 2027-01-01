import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa'];
test('all pages pass automated WCAG A/AA checks',async({page})=>{
 await page.goto('/');
 for(const name of ['Home','Discover','Themes','My Music','Settings']){
 await page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
 await expect(page.getByRole('heading',{name,level:1,exact:true})).toBeVisible();
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
 }
});
for(const name of ['Signature','Aesthetic','Anime','Cinema','Old School','Vinyl','Forest','Ocean','Aurora','Sunset','Old Kingdom','Night','Hourglass','Black Hole']){
 test(name+' light and dark modes pass accessibility checks',async({page})=>{
 await page.goto('/');
 await page.getByRole('navigation').getByRole('button',{name:'Themes'}).click();
 await page.getByRole('button',{name:new RegExp('^'+name+' ')}).click();
 for(const mode of ['Light','Dark']){
 await page.getByRole('radio',{name:mode,exact:true}).check();
 await expect(page.locator('.app')).toHaveAttribute('data-mode',mode.toLowerCase());
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
 }
 });
}
test('creates and persists custom themes',async({page})=>{
 await page.goto('/');
 await page.getByRole('navigation').getByRole('button',{name:'Themes'}).click();
 await page.getByLabel('Theme name').fill('Midnight Study');
 await page.getByRole('button',{name:'Create theme'}).click();
 await expect(page.getByRole('button',{name:'Midnight Study (selected)'})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('radio',{name:'Light',exact:true}).check();
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
 await page.reload();
 await page.getByRole('navigation').getByRole('button',{name:'Themes'}).click();
 await expect(page.getByRole('button',{name:'Midnight Study (selected)',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Delete theme Midnight Study'}).click();
 await expect(page.getByRole('button',{name:'Midnight Study',exact:true})).toHaveCount(0);
});
test('keyboard navigation and repeat controls',async({page})=>{
 await page.goto('/');await page.getByRole('heading',{name:'Home',level:1,exact:true}).waitFor();await page.bringToFront();await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Skip to content'})).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('main')).toBeFocused();
 await page.getByRole('button',{name:'Repeat: off'}).click();await expect(page.getByRole('button',{name:'Repeat: all'})).toHaveAttribute('aria-pressed','true');
});

test('playlist and favorite controls remain accessible',async({page})=>{
 await page.goto('/');
 await page.locator('input[type=file]').setInputFiles({name:'Library fixture.wav',mimeType:'audio/wav',buffer:Buffer.from('placeholder')});
 await page.getByRole('button',{name:'Add to favorites: Library fixture'}).click();
 await page.getByLabel('New playlist').fill('Study');await page.getByRole('button',{name:'Create playlist'}).click();
 await page.getByLabel('Library view').selectOption('all');
 await page.getByLabel('Add or remove Library fixture from playlist').selectOption({label:'Add to Study'});
 await page.getByLabel('Library view').selectOption({label:'Study'});
 await expect(page.getByRole('button',{name:'Play Library fixture'})).toBeVisible();
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
});

test('window finishes and transparency persist independently',async({page})=>{
 await page.goto('/');
 await page.getByRole('navigation').getByRole('button',{name:'Settings'}).click();
 const mini=page.getByRole('slider',{name:'Mini Player transparency'});
 const island=page.getByRole('slider',{name:'Floating Island transparency'});
 await mini.fill('100');
 await island.fill('25');
 await page.getByRole('button',{name:'Mini Player Clear',exact:true}).click();
 await page.reload();
 await page.getByRole('navigation').getByRole('button',{name:'Settings'}).click();
 await expect(mini).toHaveValue('100');
 await expect(island).toHaveValue('25');
 await expect(page.getByRole('button',{name:'Mini Player Clear',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('button',{name:'Floating Island Frosted glass'})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Reset transparency'}).click();
 await expect(mini).toHaveValue('42');await expect(island).toHaveValue('56');
});

test('system reduced motion is respected until a user chooses an override',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto('/');
 await page.getByRole('navigation').getByRole('button',{name:'Themes'}).click();
 const toggle=page.getByRole('checkbox',{name:'Playback animations'});
 await expect(toggle).not.toBeChecked();
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(toggle).toBeChecked();
 await toggle.uncheck();
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(toggle).not.toBeChecked();
});
test('Home separates favorites, playlists, recommendations and listening history',async({page})=>{
 await page.goto('/');
 await page.locator('input[type=file]').setInputFiles([{name:'Liked fixture.wav',mimeType:'audio/wav',buffer:Buffer.from('placeholder A')},{name:'Unplayed fixture.wav',mimeType:'audio/wav',buffer:Buffer.from('placeholder B')}]);
 await page.getByRole('button',{name:'Add to favorites: Liked fixture'}).click();
 await page.getByLabel('New playlist').fill('Focus');await page.getByRole('button',{name:'Create playlist'}).click();
 await page.getByLabel('Library view').selectOption('all');
 await page.getByLabel('Add or remove Liked fixture from playlist').selectOption({label:'Add to Focus'});
 await page.getByRole('navigation').getByRole('button',{name:'Home',exact:true}).click();
 await expect(page.getByRole('region',{name:'Favorites'}).getByRole('button',{name:'Play Liked fixture'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Recommended for you'}).getByRole('button',{name:'Play Unplayed fixture'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Recommended for you'}).getByRole('button',{name:'Play Liked fixture'})).toHaveCount(0);
 await expect(page.getByRole('region',{name:'Your playlists'}).getByRole('button',{name:/^Focus/})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Recently played',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Recently played',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Recently played',exact:true})).toBeVisible();
 await expect(page.getByRole('region',{name:'Favorites'})).toHaveCount(0);
 await page.getByRole('button',{name:'Back to Home'}).click();
 await page.getByRole('region',{name:'Your playlists'}).getByRole('button',{name:/^Focus/}).click();
 await expect(page.getByLabel('Library view')).toHaveValue(await page.getByLabel('Library view').locator('option',{hasText:'Focus'}).getAttribute('value')??'');
});

test('unified discovery finds local music offline and persists its wishlist',async({page})=>{
 await page.goto('/');
 await page.locator('input[type=file]').setInputFiles([{name:'Evening Rain.wav',mimeType:'audio/wav',buffer:Buffer.from('fixture A')},{name:'Daylight.wav',mimeType:'audio/wav',buffer:Buffer.from('fixture B')}]);
 await page.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();
 const search=page.getByRole('textbox',{name:'Search music or paste a link'});
 await search.fill('evening rain');await search.press('Enter');
 await expect(page.getByRole('region',{name:'Local matches'}).getByRole('button',{name:'Play Evening Rain'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Play Daylight'})).toHaveCount(0);
 await page.getByRole('button',{name:'Save search to wishlist'}).click();
 await expect(page.getByRole('button',{name:'Search again: evening rain'})).toBeVisible();
 expect((await new AxeBuilder({page}).withTags(tags).analyze()).violations).toEqual([]);
 await page.reload();await page.getByRole('navigation').getByRole('button',{name:'Discover',exact:true}).click();
 await expect(page.getByRole('button',{name:'Search again: evening rain'})).toBeVisible();
 await page.getByRole('button',{name:'Remove saved search: evening rain'}).click();
 await expect(page.getByRole('button',{name:'Search again: evening rain'})).toHaveCount(0);
 await search.fill('https://audius.co/artist/song');
 await expect(page.getByRole('button',{name:'Play link'})).toBeDisabled();
});
