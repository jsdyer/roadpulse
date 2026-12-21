"""Use the same map and comparison controls on separate provincial pages."""
from html import escape
import json

BASE='https://coolcode.ca/roadpulse/'

CARD=BASE+'road-pulse.png'
CARD_ALT='Road Pulse by CoolCode.ca, with a winding highway through a mountain pass at sunset.'


def page_head(code, info):
    """Keep the search result and the previews for a provincial URL in sync."""
    url=BASE+info['path']
    title=info['name']+' Road Reports, Construction and Event History · CoolCode'
    description=info['coverage']+' Compare saved reports, inspect schedules and map matching roads.'
    if code=='bc':
        title='BC Road Closures & Northbound Border Wait Comparison · Road Pulse'
        description=('Map saved BC road closures, explore DriveBC history and compare northbound border waits '
                     'at Peace Arch and Pacific Highway with your extra driving time.')

    app={
        '@context':'https://schema.org',
        '@type':'WebApplication',
        'name':'Road Pulse · '+info['name'],
        'url':url,
        'description':description,
        'image':CARD,
        'inLanguage':'en-CA',
        'applicationCategory':'TravelApplication',
        'operatingSystem':'Any',
        'browserRequirements':'Requires JavaScript',
        'isAccessibleForFree':True,
        'offers':{'@type':'Offer','price':'0','priceCurrency':'CAD'},
        'isPartOf':{'@type':'WebSite','name':'CoolCode','url':'https://coolcode.ca/'}
    }
    # Script data is raw text. Prevent closing tags without HTML-escaping JSON.
    structured=json.dumps(app,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    return f"""<title>{escape(title)}</title>
<meta name="description" content="{escape(description)}">
<link rel="canonical" href="{escape(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CoolCode">
<meta property="og:locale" content="en_CA">
<meta property="og:url" content="{escape(url)}">
<meta property="og:title" content="{escape(title)}">
<meta property="og:description" content="{escape(description)}">
<meta property="og:image" content="{CARD}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{CARD_ALT}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{escape(title)}">
<meta name="twitter:description" content="{escape(description)}">
<meta name="twitter:image" content="{CARD}">
<meta name="twitter:image:alt" content="{CARD_ALT}">
<script type="application/ld+json">{structured}</script>"""


def publish(stage, template):
    if template.count('<!-- province metadata -->') != 1:
        raise ValueError('Expected one province metadata slot')
    provinces=json.loads((stage/'provinces.json').read_text())
    latest={}
    for code in provinces:
        folder=stage/'data'/('' if code=='bc' else code)
        latest[code]=json.loads((folder/'index.json').read_text())['captures'][0]
    for code,info in provinces.items():
        name=info['name']
        prefix='../' if info['path'] else './'
        links=[]
        for key,other in provinces.items():
            item=latest[key]
            current=' aria-current="page"' if key==code else ''
            stamp=item['capturedAt'][:16].replace('T',' ')
            links.append(f'<a href="{prefix+other["path"]}"{current}><b>{escape(other["name"])}</b>'
                         f'<span>{item["count"]:,} reports · {stamp} UTC</span></a>')
        nav=f"""<section class="province-picker" aria-label="Choose a province"><strong>Choose a province</strong>
        <div>{''.join(links)}</div><p>Each feed covers different roads and report types. Counts describe saved reports.
        For other regions, check the <a href="#other-regions">official road services</a>.</p></section>"""
        publisher=info['publisher']
        label=publisher if code=='bc' else publisher+' via Esri Canada'
        attribution=f'Road Pulse saves <a href="{info["catalog"]}">{label}</a> records. Checks are scheduled every six hours. Feed and collection delays can leave older observations in view.'
        licence=f'Contains information licensed under the <a href="{info["terms"]}">{info["licence"]}</a>.'
        if code in ('ab','nb'):
            licence=f'Source © Government of {name}. Adapted for independent public education. <a href="{info["terms"]}">Source and reuse terms</a>.'
        status=('DriveBC active records can include future work. Archived records can be outdated or invalid.' if code=='bc' else
                'Published means present in the selected Esri Canada layer. It does not establish current road conditions. '
                'We adapt field names and compare publisher IDs within each feed. IDs can change or be reused. '
                'The mirror supplies calendar dates and has no comparable DriveBC severity scale.')
        other_regions="""<details id="other-regions"><summary>Official road services outside these archives</summary>
        <p>These links open external services. Road Pulse does not collect their reports.</p>
        <a href="https://hotline.gov.sk.ca/">Saskatchewan</a> ·
        <a href="https://www.quebec511.info/">Québec</a> ·
        <a href="https://511.novascotia.ca/">Nova Scotia</a> · <a href="https://511.gov.pe.ca/">Prince Edward Island</a> ·
        <a href="https://511nl.ca/">Newfoundland and Labrador</a> · <a href="https://511yukon.ca/">Yukon</a> ·
        <a href="https://drivenwt.ca/">Northwest Territories</a></details>"""
        page=template.replace('href="./','href="'+prefix).replace('src="./','src="'+prefix)
        page=page.replace('<body ',f'<body data-province="{code}" data-publisher="{escape(label)}" ')
        page=page.replace('<!-- province navigation -->',nav).replace('<!-- province name -->',name)
        page=page.replace('<!-- coverage -->',escape(info['coverage'])).replace('<!-- attribution -->',attribution)
        page=page.replace('<!-- licence -->',licence).replace('<!-- status explanation -->',status)
        page=page.replace('</div></main>',other_regions+'</div></main>').replace('British Columbia / Road observations',name+' / Road observations')
        page=page.replace('class="route-number">BC','class="route-number">'+code.upper())
        page=page.replace('https://www.drivebc.ca/',info['live']).replace('at DriveBC ↗','at '+publisher+' ↗').replace('>DriveBC</a>','>'+publisher+'</a>')
        if code!='bc':
            page=page.replace('<option value="ACTIVE">Active, including planned</option><option value="ARCHIVED">Archived by source</option>','<option value="PUBLISHED">In the published layer</option>')
            page=page.replace('<label>Area<select','<label hidden>Area<select').replace('<label>Severity<select','<label hidden>Severity<select')
            page=page.replace('major severity','projects' if code=='on' else 'closure reports')
            page=page.replace('<span><i class="map-swatch major-swatch"></i>Major</span>','').replace('<span><i class="map-swatch moderate-swatch"></i>Moderate</span>','').replace('Minor / unknown','Published report')
            page=page.replace('<option value="severity">Severity</option>','')
        page=page.replace('<!-- province metadata -->',page_head(code,info))
        target=stage/info['path']
        target.mkdir(exist_ok=True)
        (target/'index.html').write_text(page,encoding='utf-8')
    urls=''.join('<url><loc>'+BASE+item['path']+'</loc></url>' for item in provinces.values())
    (stage/'sitemap.xml').write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls+'</urlset>')
