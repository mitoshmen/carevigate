module.exports=async function nav(page,route){
 const desktop=page.locator('#nav-'+route);
 if(await desktop.isVisible())return desktop.click();
 if(!(await page.locator('#menu-toggle').isVisible())){await page.evaluate(()=>{document.activeElement?.blur();scrollTo(0,0);});await page.locator('#menu-toggle').waitFor({state:'visible'});}
 await page.locator('#menu-toggle').click();
 await page.locator('#section-menu [data-menu-route="'+route+'"]').click();
};
