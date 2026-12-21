from html import unescape
import json
import re
import struct
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build import ROOT, build, metadata
from pages import page_head


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        shutil.copytree(ROOT / "web", self.root / "web")
        shutil.copyfile(ROOT / "tool.json", self.root / "tool.json")
        shutil.copyfile(ROOT / "README.md", self.root / "README.md")

    def edit(self, **changes):
        tool = json.loads((self.root / "tool.json").read_text())
        tool.update(changes)
        (self.root / "tool.json").write_text(json.dumps(tool))

    def test_build_is_scoped_to_web_and_escapes_metadata(self):
        (self.root / "private.txt").write_text("must not publish")
        self.edit(title='<img src=x onerror="bad()">')
        build(self.root)
        page = (self.root / "dist/index.html").read_text()
        self.assertIn('&lt;img', page)
        self.assertNotIn('<img', page)
        self.assertNotIn('{{', page)
        self.assertIn('href="./style.css"', page)
        self.assertIn('compare northbound border waits', page)
        self.assertTrue((self.root / "dist/detour-model.mjs").is_file())
        self.assertFalse((self.root / "dist/private.txt").exists())
        self.assertTrue((self.root / "dist/.nojekyll").exists())

    def test_every_province_has_its_own_search_and_social_metadata(self):
        build(self.root)
        dist = self.root / "dist"
        image = (dist / "road-pulse.png").read_bytes()
        self.assertEqual(image[:8], b"\x89PNG\r\n\x1a\n")
        self.assertEqual(struct.unpack(">II", image[16:24]), (1200, 630))
        base = "https://coolcode.ca/roadpulse/"
        for code, info in json.loads((dist / "provinces.json").read_text()).items():
            with self.subTest(province=code):
                head = (dist / info["path"] / "index.html").read_text().split("</head>")[0]
                url = base + info["path"]
                self.assertEqual(re.findall(r'<link rel="canonical" href="([^"]+)">', head), [url])
                titles = re.findall(r"<title>(.*?)</title>", head)
                self.assertEqual(len(titles), 1)
                title = unescape(titles[0])
                tags = re.findall(r'<meta (?:name|property)="([^"]+)" content="([^"]*)">', head)
                meta = {key: unescape(value) for key, value in tags}
                self.assertEqual(len(tags), len(meta), "Duplicate metadata")
                if code == "bc":
                    self.assertIn("BC Road Closures", title)
                    self.assertIn("Northbound Border Wait", title)
                    self.assertIn("BC road closures", meta["description"])
                    self.assertIn("compare northbound border waits", meta["description"])
                else:
                    self.assertEqual(title, info["name"] + " Road Reports, Construction and Event History · CoolCode")
                    self.assertTrue(meta["description"].startswith(info["coverage"]))
                self.assertEqual(meta["og:url"], url)
                self.assertEqual(meta["twitter:card"], "summary_large_image")
                for prefix in ("og:", "twitter:"):
                    self.assertEqual(meta[prefix+"title"], title)
                    self.assertEqual(meta[prefix+"description"], meta["description"])
                    self.assertEqual(meta[prefix+"image"], base+"road-pulse.png")
                    self.assertTrue(meta[prefix+"image:alt"])
                scripts = re.findall(r'<script type="application/ld\+json">(.*?)</script>', head)
                self.assertEqual(len(scripts), 1)
                app = json.loads(scripts[0])
                self.assertEqual(app["@type"], "WebApplication")
                self.assertIn(info["name"], app["name"])
                self.assertEqual(app["url"], url)
                self.assertEqual(app["description"], meta["description"])
                self.assertEqual(app["image"], meta["og:image"])

    def test_province_copy_cannot_end_a_json_ld_block(self):
        payload = 'A & B "road" </script><script>alert(1)</script>'
        head = page_head("on", {"name": "Ontario", "path": "ontario/", "coverage": payload})
        self.assertEqual(head.count("</script>"), 1)
        self.assertIn("A &amp; B &quot;road&quot; &lt;/script&gt;", head)
        data = json.loads(head.split('type="application/ld+json">')[1].split("</script>")[0])
        self.assertTrue(data["description"].startswith(payload))

    def test_washington_credit_is_visible_and_travels_with_the_download(self):
        source = json.loads((self.root / "web/data/wa/archive.json").read_text())
        build(self.root)
        self.assertIn("Data provided by WSDOT", (self.root / "dist/index.html").read_text())
        output = json.loads((self.root / "dist/data/wa/archive.json").read_text())
        self.assertEqual(output["attribution"], "Data provided by WSDOT")
        self.assertTrue(output["disclaimer"].startswith("https://wsdot.wa.gov/"))
        self.assertEqual(source["samples"], output["samples"])

    def test_reporting_is_scoped_to_initialized_coolcode_tools(self):
        for owner, slug, enabled in [
            ("jsdyer", "coolcode-tool-template", False),
            ("another-owner", "my-tool", False),
            ("jsdyer", "my-tool", True),
        ]:
            with self.subTest(owner=owner, slug=slug):
                self.edit(id=slug, url=f"/{slug}/", source=f"https://github.com/{owner}/{slug}")
                build(self.root)
                page = (self.root / "dist/index.html").read_text()
                self.assertEqual('/assets/tool-metrics.js' in page, enabled)
                self.assertEqual(f'https://coolcode.ca/report/?tool={slug}' in page, enabled)
                self.assertNotIn("{{", page)

    def test_url_matches_tool_id(self):
        self.edit(url="/different/")
        with self.assertRaises(ValueError): metadata(self.root)

    def test_requires_a_source_sentence_and_a_guide_note(self):
        (self.root / "README.md").write_text("# A tool")
        with self.assertRaisesRegex(ValueError, "README note"):
            metadata(self.root)
        self.edit(data_info={"mode": "local", "detail": ""})
        with self.assertRaisesRegex(ValueError, "homepage card"):
            metadata(self.root)

    def test_browser_access_is_explicit(self):
        self.edit(access="install")
        with self.assertRaisesRegex(ValueError, "immediately usable"):
            metadata(self.root)

    def test_failed_build_keeps_existing_output(self):
        build(self.root)
        existing = (self.root / "dist/index.html").read_bytes()
        self.edit(source="javascript:bad()")
        with self.assertRaises(ValueError): build(self.root)
        self.assertEqual((self.root / "dist/index.html").read_bytes(), existing)


if __name__ == "__main__": unittest.main()
