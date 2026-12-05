import asyncio
from playwright.async_api import async_playwright
B='http://localhost:8080'
async def main():
 async with async_playwright() as p:
  br=await p.chromium.launch()
  h=await (await br.new_context()).new_page(); g=await (await br.new_context(viewport={'width':390,'height':844})).new_page()
  errs=[]
  for x in (h,g): x.on('pageerror',lambda e: errs.append(str(e)))
  await h.goto(B); await h.get_by_label('Your display name').fill('Host'); await h.get_by_role('button',name='Create room',exact=True).click()
  await h.wait_for_url('**/room/*'); url=h.url
  await g.goto(url); await g.get_by_placeholder('Your name',exact=True).fill('Guest'); await g.get_by_role('button',name='Enter room',exact=True).click()
  await h.get_by_role('button',name='Let in',exact=True).click(); await g.get_by_placeholder('Message the room…').wait_for(timeout=20000)
  await h.get_by_role('tab',name='Upload',exact=True).click(); await h.set_input_files('input[type=file][accept*=video]','/tmp/browser/fx.webm')
  await h.wait_for_function('document.querySelector("video")?.readyState>=2',timeout=60000)
  await g.wait_for_function('document.querySelector("video")?.readyState>=2',timeout=30000)
  await h.get_by_label('Subtitles',exact=True).first.click()
  await h.set_input_files('[data-testid=subtitle-input]','/tmp/browser/fx.srt')
  await h.keyboard.press('Escape')
  await g.get_by_test_id('subtitle-text').wait_for(timeout=20000)
  print('PASS subtitle shared:', await g.get_by_test_id('subtitle-text').inner_text())
  await h.get_by_label('Play',exact=True).click()
  await g.get_by_role('status').wait_for(timeout=10000); print('PASS guest sees countdown')
  await h.screenshot(path='/tmp/browser/cd.png')
  await h.wait_for_function('document.querySelector("video")?.currentTime>1',timeout=15000)
  await g.wait_for_function('document.querySelector("video")?.currentTime>1',timeout=15000)
  d=abs(await h.evaluate('document.querySelector("video").currentTime')-await g.evaluate('document.querySelector("video").currentTime'))
  print('PASS both playing, drift',round(d,2)); await g.wait_for_timeout(500); await g.screenshot(path='/tmp/browser/g.png'); print('errors',errs)
asyncio.run(main())
