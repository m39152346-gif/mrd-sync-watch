"""Live guest-room regression test. Run with a local WebM fixture path as argv[1]."""
import asyncio
import sys
from pathlib import Path
from playwright.async_api import async_playwright

BASE = 'http://localhost:8080'
OUT = Path('/tmp/browser/room-check')

async def main():
 async with async_playwright() as p:
  browser = await p.chromium.launch(headless=True)
  host_context = await browser.new_context(permissions=['clipboard-read', 'clipboard-write'])
  guest_context = await browser.new_context(viewport={'width':390,'height':844})
  third_context = await browser.new_context()
  host = await host_context.new_page()
  guest = await guest_context.new_page()
  third = await third_context.new_page()
  errors = []
  rpc_requests = {}
  for label, page in [('host',host),('guest',guest),('third',third)]:
   page.on('pageerror', lambda e: errors.append(str(e)))
   page.on('request', lambda r, label=label: rpc_requests.__setitem__(label,r) if '/rest/v1/rpc/sw_snapshot' in r.url else None)
  await host.goto(BASE)
  await host.get_by_label('Your display name').fill('Host Test')
  await host.get_by_role('button',name='Create room',exact=True).click()
  await host.wait_for_url('**/room/*')
  await host.get_by_label('Copy private host recovery link').wait_for()
  room_url=host.url
  code=room_url.split('/')[-1]
  async def rpc(page,label,fn,args):
   req=rpc_requests[label]
   headers={k:v for k,v in (await req.all_headers()).items() if not k.startswith(':')}
   res=await page.request.post(req.url.rsplit('/',1)[0]+'/'+fn,headers=headers,data=args)
   return res
  await host.get_by_label('Copy private host recovery link').click()
  await host.get_by_text('Private host link copied',exact=False).wait_for()
  recovery=await host.evaluate('navigator.clipboard.readText()')
  assert '#host=' in recovery
  for page, name in [(guest,'Guest Test'),(third,'Third Test')]:
   await page.goto(room_url)
   await page.get_by_placeholder('Your name',exact=True).fill(name)
   await page.get_by_role('button',name='Enter room',exact=True).click()
   await page.get_by_role('heading',name='Waiting to be let in…').wait_for()
   await host.get_by_role('button',name='Let in',exact=True).click()
   await page.get_by_placeholder('Message the room…').wait_for(timeout=20000)
  print('PASS: host approved two guests')
  await guest.get_by_role('button',name='Watching · 3',exact=True).click()
  await guest.get_by_text('Host Test',exact=True).wait_for()
  await guest.get_by_text('Guest Test',exact=True).wait_for()
  await guest.get_by_text('Third Test',exact=True).wait_for()
  assert await guest.get_by_label('Copy private host recovery link').count() == 0
  assert await guest.get_by_role('button',name='Remove Third Test',exact=True).count() == 0
  # Concrete permission checks against the real database, not just hidden buttons.
  snapshot=await (await rpc(host,'host','sw_snapshot',{'_code':code})).json()
  room_id=snapshot['room_id']
  third_id=next(v['id'] for v in snapshot['participants'] if v['display_name']=='Third Test')
  response=await rpc(guest,'guest','sw_review',{'_room':room_id,'_participant':third_id,'_approve':True})
  assert response.status in (401,403), response.status
  response=await rpc(guest,'guest','sw_kick',{'_room':room_id,'_participant':third_id})
  assert response.status in (401,403), response.status
  response=await rpc(guest,'guest','sw_delete_room',{'_code':code})
  assert await response.json() is False
  print('PASS: guests cannot approve, kick or delete rooms')
  await guest.get_by_role('button',name='Chat',exact=True).click()
  await guest.get_by_placeholder('Message the room…').fill('Together test')
  await guest.get_by_label('Send message',exact=True).click()
  await host.get_by_text('Together test',exact=True).wait_for(timeout=20000)
  print('PASS: chat delivered')
  await host.get_by_role('tab',name='Upload',exact=True).click()
  await host.set_input_files('input[type=file]',sys.argv[1])
  await host.locator('video').wait_for(timeout=60000)
  await host.wait_for_function('document.querySelector("video")?.readyState >= 2',timeout=60000)
  await guest.locator('video').wait_for(timeout=30000)
  await host.get_by_label('Play',exact=True).click()
  await host.wait_for_function('document.querySelector("video")?.currentTime > 1')
  await guest.wait_for_function('document.querySelector("video")?.currentTime > 1',timeout=30000)
  await guest.get_by_label('Pause',exact=True).click()
  await host.wait_for_function('document.querySelector("video")?.paused === true')
  print('PASS: upload, playback and guest pause synchronized')
  await host.reload()
  await host.get_by_label('Copy private host recovery link').wait_for(timeout=20000)
  print('PASS: host reload retained access')
  await host.get_by_label('Full screen',exact=True).click()
  await host.locator('.watch-stage--fullscreen').wait_for()
  bounds=await host.locator('video').bounding_box()
  size=await host.evaluate('({width:innerWidth,height:innerHeight})')
  assert bounds and bounds['y']>=-1 and bounds['y']+bounds['height']<=size['height']+1
  assert await host.locator('video').evaluate('(v)=>getComputedStyle(v).objectFit')=='contain'
  await host.screenshot(path=str(OUT/'fullscreen-desktop.png'))
  await host.get_by_label('Exit full screen',exact=True).click()
  # Force the iPhone-style fallback, with a landscape viewport.
  await guest.set_viewport_size({'width':844,'height':390})
  await guest.evaluate('Element.prototype.requestFullscreen = undefined')
  await guest.get_by_label('Full screen',exact=True).click()
  await guest.locator('.watch-stage--fullscreen').wait_for()
  bounds=await guest.locator('video').bounding_box()
  assert bounds and bounds['y']>=-1 and bounds['y']+bounds['height']<=391
  await guest.get_by_label('Play',exact=True).click()
  await guest.mouse.move(0,0)
  await guest.get_by_label('Show controls',exact=True).wait_for(timeout=6000)
  await guest.screenshot(path=str(OUT/'fullscreen-mobile.png'))
  await guest.get_by_label('Show controls',exact=True).click()
  await guest.get_by_label('Exit full screen',exact=True).click()
  await guest.set_viewport_size({'width':390,'height':844})
  await guest.get_by_label('Pause',exact=True).click()
  await guest.screenshot(path=str(OUT/'mobile-chat.png'))
  assert await guest.locator('body').evaluate('(e)=>e.scrollWidth<=innerWidth')
  print('PASS: uncropped fullscreen desktop/mobile, hidden controls and exit')
  await host.get_by_label('Remove Third Test',exact=True).click()
  await host.get_by_role('button',name='Remove viewer',exact=True).click()
  await third.get_by_role('heading',name="You weren't let in",exact=True).wait_for(timeout=20000)
  await third.reload()
  await third.get_by_role('heading',name="You weren't let in",exact=True).wait_for(timeout=20000)
  print('PASS: removal revokes previous approval across reload')
  recovery_context=await browser.new_context(viewport={'width':390,'height':844})
  recovered=await recovery_context.new_page()
  await recovered.goto(recovery)
  await recovered.get_by_label('Copy private host recovery link').wait_for(timeout=20000)
  assert '#host=' not in recovered.url
  print('PASS: private host recovery on a new browser')
  await recovered.get_by_role('link',name='SyncWatch',exact=True).click()
  await recovered.get_by_label(f'Delete room {code}',exact=True).wait_for(timeout=20000)
  await recovered.get_by_label(f'Delete room {code}',exact=True).click()
  await recovered.get_by_role('button',name='Delete room',exact=True).click()
  await recovered.get_by_text('Room deleted',exact=True).wait_for()
  await guest.reload()
  await guest.get_by_role('heading',name=f'Room {code} not found',exact=True).wait_for()
  print('PASS: owner deletes recent room, unavailable to guests')
  assert not errors, errors
  print('PASS: no browser errors')
  await browser.close()

asyncio.run(main())
