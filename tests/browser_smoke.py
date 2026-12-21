"""CI-only browser smoke. Real source fixture plus labelled in-memory comparison variants."""
import os
import functools
import base64
import csv
import http.server
import json
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class QuietHandler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass

def detour_smoke(browser,base,output,failures):
 # A real WSDOT pair kept here so the scheduled archive can rotate independently.
 page=browser.new_page(viewport={'width':1280,'height':900},timezone_id='America/Halifax')
 page.on('pageerror',lambda e:failures.append(str(e)))
 waits={'I5':[1797715500,35],'SR543':[1797715500,15],'I5Nexus':[1797715500,20],
        'SR543Nexus':[1797715500,10],'SR543TrucksFast':[1797715500,5]}
 latest={'I5':[1797798300,15],'SR543':[1797798300,15]}
 history={'samples':[{'checked':'2026-12-20T20:27:01+00:00','waits':latest},
                     {'checked':'2026-12-19T21:27:15+00:00','waits':waits}]}
 page.route('**/data/wa/archive.json',lambda r:r.fulfill(json=history))
 url=base+'?view=washington&from=I5&to=SR543&extra=10&check=1797715635'
 page.goto(url)
 result=page.locator('#wa-reading')
 expect(result).to_contain_text('10 min faster via Pacific Highway')
 expect(result).to_contain_text('20 min of extra driving')
 expect(result).to_contain_text('1:25')
 expect(page.locator('#wa-share')).to_have_attribute('href',url)
 page.locator('#wa-detour').screenshot(path=output/'border-desktop.png')
 page.locator('#wa-presets button[value="20"]').click()
 expect(result).to_contain_text('same time')
 page.locator('#wa-swap').click()
 expect(result).to_contain_text('40 min longer via Peace Arch')
 page.locator('#wa-extra').fill('-1')
 expect(page.locator('#wa-share')).to_be_hidden()
 page.locator('#wa-extra').fill('10')
 page.locator('#wa-swap').click()
 page.locator('#wa-lane').select_option('Nexus')
 expect(result).to_contain_text('same time')
 page.set_viewport_size({'width':375,'height':812})
 page.goto(page.locator('#wa-share').get_attribute('href'))
 expect(page.locator('#wa-lane')).to_have_value('Nexus')
 expect(result).to_contain_text('same time')
 page.locator('#wa-lane').select_option('TrucksFast')
 expect(result).to_contain_text('Fewer than two')
 expect(page.locator('#wa-swap')).to_be_disabled()
 page.locator('#wa-lane').select_option('')
 page.locator('#wa-latest').click()
 expect(result).to_contain_text('10 min longer')
 page.locator('#wa-example').click()
 expect(result).to_contain_text('10 min faster')
 page.locator('#wa-detour').screenshot(path=output/'border-mobile.png')
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
 now=page.evaluate('Date.now()')
 features=[{'attributes':{'BorderCrossingDescription':'General Purpose','StateRouteID':road,
            'BorderReadingTime':now,'WaitTimeText':status}} for road,status in [('005','10 Min'),('543','Less Than 5 Min')]]
 page.route('https://data.wsdot.wa.gov/**',lambda r:r.fulfill(json={'features':features}))
 page.locator('#wa-check').click()
 expect(result).to_contain_text('Too close to call')
 assert 'check=' not in page.locator('#wa-share').get_attribute('href')
 page.locator('#wa-restore').click()
 expect(result).to_contain_text('10 min faster')
 page.goto(url.replace('1797715635','1797715634'))
 expect(page.locator('#wa-message')).to_contain_text('no longer in the archive')
 # Losing both sources after a good response must clear the old comparison.
 page.route('**/data/wa/archive.json',lambda r:r.abort())
 page.goto(url)
 expect(page.locator('#wa-cadence')).to_contain_text('unavailable')
 page.locator('#wa-check').click()
 expect(result).to_contain_text('Too close to call')
 page.route('https://data.wsdot.wa.gov/**',lambda r:r.abort())
 page.locator('#wa-check').click()
 expect(page.locator('#wa-message')).to_contain_text('No recent WSDOT response')
 expect(page.locator('#wa-detour')).to_be_hidden()
 page.close()

def main():
 output=ROOT/'browser-checks';output.mkdir(exist_ok=True)
 handler=functools.partial(QuietHandler,directory=str(ROOT/'dist'))
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),handler)
 thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
   page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
   failures=[];page.on('pageerror',lambda e:failures.append(str(e)))
   detour_smoke(browser,f'http://127.0.0.1:{server.server_port}/',output,failures)
   # Never fetch OpenStreetMap tiles in automation. Interactive geometry is real;
   # this small blank image substitutes only for the background tile service.
   tile_requests=[]
   blank_tile=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhZkAAAAASUVORK5CYII=')
   def mock_tile(route):
    tile_requests.append(route.request.url)
    route.fulfill(status=200,content_type='image/png',body=blank_tile)
   page.route('https://tile.openstreetmap.org/**',mock_tile)
   page.goto(f'http://127.0.0.1:{server.server_port}/');page.locator('.event-card').first.wait_for()
   assert int(page.locator('#total-count').inner_text().replace(',',''))>0
   assert not tile_requests, 'Offscreen maps must not prefetch tiles'
   page.set_viewport_size({'width':390,'height':844})
   quick = page.locator('#quick-searches button[data-filter=road]').first
   quick.click()
   expect(quick).to_have_attribute('aria-pressed','true')
   expect(page.locator('#active-filters')).to_be_visible()
   page.click('#clear-search')
   expect(page.locator('#query')).to_be_focused()
   expect(page.locator('#active-filters')).to_be_hidden()
   quick.click()
   quick.click()
   expect(quick).to_have_attribute('aria-pressed','false')
   page.locator('#query').press('Enter')
   expect(page.locator('#detail')).to_be_focused()
   expect(page.locator('#previous-report')).to_be_disabled()
   page.click('#next-report')
   expect(page.locator('#detail .event-id')).to_have_text(page.locator('.event-card').nth(1).get_attribute('data-event'))
   page.click('#previous-report')
   page.click('#return-card')
   expect(page.locator('.event-card').first).to_be_focused()
   page.set_viewport_size({'width':1440,'height':1000})
   page.locator('#road-map').scroll_into_view_if_needed()
   expect(page.locator('#road-map')).to_have_attribute('data-ready','true')
   expect(page.locator('[data-map-event]')).not_to_have_count(0)
   assert int(page.locator('#road-map').get_attribute('data-event-count'))>50
   assert page.locator('[data-geometry="LineString"]').count()>0
   assert page.locator('[data-geometry="Point"]').count()>0
   # Narrow to one actual point so its SVG is not obscured by neighbouring roads.
   point_id=page.locator('[data-geometry="Point"]').first.get_attribute('data-map-event')
   page.locator('#query').fill(point_id)
   expect(page.locator('#road-map')).to_have_attribute('data-event-count','1')
   expect(page.locator('.event-card')).to_have_count(1)
   page.locator('#road-map').scroll_into_view_if_needed()
   page.locator('#map-fit').click()
   page.locator('[data-map-event]').click()
   expect(page.locator('#detail .event-id')).to_have_text(point_id)
   expect(page.locator('.event-card')).to_have_attribute('aria-pressed','true')
   expect(page.locator('[data-map-event]')).to_have_attribute('data-selected','true')
   expect(page.locator('.leaflet-popup')).to_be_visible()
   page.locator('#map-toggle').click();expect(page.locator('#map-body')).to_be_hidden()
   page.locator('#map-toggle').click();expect(page.locator('#map-body')).to_be_visible()
   page.locator('#query').fill('this road cannot exist 99999999999');assert page.locator('.empty').is_visible();expect(page.locator('#road-map')).to_have_attribute('data-event-count','0')
   page.locator('#reset').click();page.locator('.event-card').first.click();assert page.locator('#detail h3').inner_text()
   with page.expect_download() as dl:page.locator('#save-json').click()
   receipt=json.loads(Path(dl.value.path()).read_text());assert receipt['tool']=='roadpulse'
   published_capture=page.locator('#capture-select').input_value()
   # A synthetic prior capture exists only in the test upload, never in published data.
   earlier=json.loads(json.dumps(receipt));earlier['capturedAt']='2020-01-01T00:00:00Z';earlier['events']=earlier['events'][:-1]
   page.locator('#import').set_input_files({'name':'test-prior.json','mimeType':'application/json','buffer':json.dumps(earlier).encode()})
   page.locator('#message').filter(has_text='Imported').wait_for()
   imported_capture=page.locator('#capture-select').input_value()
   assert imported_capture.startswith('import-')
   # Scheduled CI refreshes can add several real captures. Select identities, not
   # option positions: the previous real capture may correctly be unchanged.
   page.locator('#capture-select').select_option(published_capture)
   page.locator('#compare-select').select_option(imported_capture)
   expect(page.locator('#compare-note')).to_contain_text('matched by DriveBC')
   page.locator('#change').select_option('appeared')
   expect(page.locator('.event-card')).to_have_count(1)
   expect(page.locator('.event-card')).to_have_attribute('data-event', receipt['events'][-1]['id'])
   page.locator('#reset').click();page.locator('#save-watch').click();assert page.locator('#watch-list button').count()>=2
   page.locator('#road-map').scroll_into_view_if_needed()
   page.screenshot(path=str(output/'desktop.png'),full_page=True)
   assert tile_requests
   assert page.locator('#map-attribution a').first.get_attribute('href')=='https://www.openstreetmap.org/copyright'
   page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(output/'mobile.png'),full_page=True)
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   # Tile-service failures must leave geometry and records usable.
   failed_map=browser.new_page(viewport={'width':1200,'height':900})
   failed_map.route('https://tile.openstreetmap.org/**',lambda route:route.abort())
   failed_map.goto(f'http://127.0.0.1:{server.server_port}/')
   failed_map.locator('.event-card').first.wait_for()
   failed_map.locator('#road-map').scroll_into_view_if_needed()
   expect(failed_map.locator('#map-tile-status')).to_contain_text('background tiles could not load')
   expect(failed_map.locator('[data-map-event]')).not_to_have_count(0)
   expect(failed_map.locator('.event-card').first).to_be_attached()
   failed_map.close()
   for slug,code in [('manitoba','mb'),('ontario','on'),('alberta','ab'),('new-brunswick','nb')]:
    page.locator('.province-picker a',has_text=slug.replace('-',' ').title()).click()
    expect(page.locator('body')).to_have_attribute('data-province',code)
    expect(page.locator('#save-json')).to_be_enabled()
    if page.locator('#total-count').inner_text()=='0':continue
    page.locator('.event-card').first.wait_for()
    assert page.locator('#detail .event-id').inner_text().startswith(code+'511/')
    page.locator('#quick-searches button').first.click()
    expect(page.locator('.event-card').first).to_be_visible()
    assert page.locator('#watch-list button').count()==0
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    assert 'Esri Canada' in page.locator('#map-attribution').inner_text()
    with page.expect_download() as download:
     page.locator('#save-json').click()
    assert json.loads(download.value.path().read_text())['publisher'].startswith(slug.replace('-',' ').title())
   page.locator('#query').fill('local query survives')
   page.locator('#wa-switch').click()
   page.locator('#wa-cards button').first.wait_for()
   expect(page.locator('.wa-heading')).to_contain_text('Data provided by WSDOT')
   assert page.locator('#wa-cards button').count()>=3
   page.route('https://data.wsdot.wa.gov/**',lambda r:r.abort())
   page.locator('#wa-check').click()
   expect(page.locator('#wa-message')).to_contain_text('saved estimates')
   page.locator('[data-wa-view="routes"]').click()
   page.locator('#wa-trip-list button').first.wait_for()
   page.locator('#wa-route-query').fill('Tacoma')
   expect(page.locator('#wa-trip-list')).to_contain_text('Tacoma')
   if page.locator('#wa-pair option').count()>1:
    page.locator('#wa-pair').select_option(index=1)
    expect(page.locator('#wa-trip')).to_contain_text('Side by side')
   page.locator('[data-wa-view="work-zones"]').click()
   page.locator('#wa-work-list button').first.wait_for()
   page.locator('#wa-road').select_option(index=1)
   chosen=page.locator('#wa-road').input_value()
   page.locator('#wa-work-list button').first.click()
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   page.locator('#ca-switch').click()
   expect(page.locator('#query')).to_have_value('local query survives')
   page.locator('#wa-switch').click()
   expect(page.locator('#wa-road')).to_have_value(chosen)
   page.locator('[data-wa-view="routes"]').click()
   expect(page.locator('#wa-route-query')).to_have_value('Tacoma')
   page.set_viewport_size({'width':320,'height':850})
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   page.goto(f'http://127.0.0.1:{server.server_port}/?view=history&year=2025&road=5')
   expect(page.locator('#hh-compare button').first).to_contain_text('100 days')
   assert 'highwayframe/#area=bc&q=5+' in page.locator('#hh-records a').first.get_attribute('href')
   page.locator('#hh-months button').nth(9).click()
   expect(page.locator('#hh-subtitle')).to_contain_text('October')
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   page.locator('#hh-road').select_option('1')
   expect(page.locator('#hh-title')).to_contain_text('Highway 1')
   page.locator('#hh-year').select_option('2017')
   months=page.locator('#hh-months button')
   expect(months.nth(7).locator('strong')).to_have_text('–')
   months.nth(7).click()
   expect(page.locator('#hh-subtitle')).to_have_text('August 2017 · No reports for this road')
   expect(page.locator('#hh-day-title')).to_contain_text('No reports for this road')
   expect(months.nth(2).locator('strong')).to_have_text('0')
   months.nth(2).click()
   expect(page.locator('#hh-day-title')).to_have_text('2017-03-03 · 0 matching updates')
   page.locator('#hh-year').select_option('2006')
   expect(page.locator('#hh-status')).to_contain_text('231 calendar dates')
   months.nth(1).click()
   expect(page.locator('#hh-subtitle')).to_have_text('February 2006 · No reports for this road')
   page.locator('#hh-days button').first.click()
   expect(page.locator('#hh-day-title')).to_have_text('2006-02-01 · No provincial records')
   expect(page.locator('#hh-years button')).to_have_count(20)
   page.locator('#hh-years button').last.click()
   expect(page.locator('#hh-title')).to_contain_text('2025')
   page.locator('#hh-road').select_option('route:Highway 3')
   page.locator('#hh-kind').select_option('closed')
   expect(page.locator('#hh-total')).to_contain_text('91 matching dates')
   expect(page.locator('#hh-total')).to_contain_text('81 distinct report IDs')
   with page.expect_download() as saved:
    page.locator('#hh-export').click()
   with saved.value.path().open(encoding='utf-8',newline='') as f:
    annual={item['year']:item for item in csv.DictReader(f)}
   assert len(annual)==20 and annual['2006']['provincial_dates']=='231'
   for year,dates,ids in [('2009','31','36'),('2010','36','36'),('2013','45','44'),('2017','77','98'),('2025','91','81')]:
    record=annual[year]
    assert (record['matching_dates'],record['distinct_ids'])==(dates,ids)
    assert record['area']=='Highway 3' and record['filter']=='closed'
    assert record['source_csv'].startswith('https://catalogue.data.gov.bc.ca/')
   page.locator('#hh-season summary').click()
   expect(page.locator('#hh-season-list>div')).to_have_count(20)
   expect(page.locator('#hh-season-list>div').first).to_contain_text('4 matching dates')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   with page.expect_download() as saved:
    page.locator('#hh-month-export').click()
   with saved.value.path().open(encoding='utf-8',newline='') as f:
    nov={item['year']:item for item in csv.DictReader(f)}
   assert len(nov)==20 and nov['2021']['matching_dates']=='13' and nov['2017']['distinct_ids']=='10'
   page.select_option('#hh-season-month','01')
   expect(page.locator('#hh-season-list>div').last).to_contain_text('1 province-wide')
   page.select_option('#hh-season-month','11')
   first=page.locator('#hh-season-list>div').first.locator('a').first
   expect(first).to_have_text('2025-11-05')
   first.click()
   expect(page.locator('#hh-day-title')).to_contain_text('2025-11-05')
   expect(page.locator('#hh-day-title')).to_be_in_viewport()
   page.locator('#hh-days button').nth(5).click()
   expect(page.locator('#hh-day-title')).to_contain_text('2025-11-06')
   expect(page.locator('#hh-days button').nth(5)).to_be_in_viewport()
   expect(page.locator('#hh-days button').nth(5)).to_be_focused()
   page.locator('#hh-year').select_option('2017')
   expect(page.locator('#hh-total')).to_contain_text('77 matching dates')
   expect(page.locator('#hh-total')).to_contain_text('98 distinct report IDs')
   page.locator('#hh-year').select_option('2025')
   expect(page.locator('#hh-total')).to_contain_text('91 matching dates')
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   page.screenshot(path=output/'bc-history-mobile.png',full_page=True)
   page.locator('#hh-compare button').first.click()
   expect(page.locator('#hh-total')).to_contain_text('203 matching dates')
   page.locator('#hh-estimates summary').click()
   expect(page.locator('#hh-estimate-count')).to_contain_text('2 of 41')
   expect(page.locator('#hh-estimate')).to_have_value('DBC-73417')
   expect(page.locator('#hh-trace-list li')).to_have_count(4)
   expect(page.locator('#hh-trace-list .revised')).to_have_count(2)
   expect(page.locator('#hh-trace-list')).to_contain_text('12:34:42')
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   page.locator('#hh-threshold').select_option('1')
   page.locator('#hh-estimate').select_option('DBC-84732')
   expect(page.locator('#hh-trace-list')).to_contain_text('Gap in dated estimates')
   page.reload()
   expect(page.locator('#hh-trace-title')).to_contain_text('DBC-84732')
   page.locator('#hh-threshold').select_option('2')
   expect(page.locator('#hh-trace-title')).to_contain_text('DBC-73417')
   page.locator('#hh-trace-list a').first.click()
   expect(page.locator('#hh-day-title')).to_contain_text('2025-03-01')
   page.locator('#hh-find').fill('DBC-73417')
   page.locator('#hh-results a').first.click()
   expect(page.locator('#hh-records').first).to_contain_text('6:00 PM PST')
   expect(page.locator('#hh-records').first).to_contain_text('7 source rows')
   assert 'drivebc_events_hist_2025.csv' in page.locator('#hh-source a').get_attribute('href')
   assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
   page.set_viewport_size({'width':1440,'height':1000})
   page.locator('a[href*="DBC-35063"]').first.click()
   expect(page.locator('#hh-records details[open] li')).to_have_count(16)
   page.locator('#hh-records li a').nth(3).click()
   expect(page.locator('#hh-day-title')).to_contain_text('2021-11-17')
   expect(page.locator('#hh-records strong').first).to_contain_text('Washout')
   page.screenshot(path=output/'bc-history-desktop.png',full_page=True)
   assert not failures,failures
   browser.close()
 finally:server.shutdown();server.server_close()
if __name__=='__main__':main()
