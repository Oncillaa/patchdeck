"""Optional UI acceptance test. Needs Python Playwright and its Chromium (or PATCHDECK_CHROMIUM)."""
import json
import os
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
COUNTS = []
PATCH = "--- original path\n+++ invisible<demo>.txt\n@@ -1 +1 @@\n-previous\n+<not-an-element>\n"

def assert_that(condition, label):
    assert condition, label
    COUNTS.append(label)

def run():
    with tempfile.TemporaryDirectory() as temp, subprocess.Popen(
        ["node", "server.mjs"], cwd=ROOT, env={**os.environ, "PORT":"0","BASE_PATH":"/apps/patchdeck/"},
        stdout=subprocess.PIPE, text=True
    ) as server:
        try:
            url = server.stdout.readline().strip().split()[-1]
            with sync_playwright() as pw:
                options = {"headless":True, "args":["--disable-dev-shm-usage"]}
                if os.getenv("PATCHDECK_CHROMIUM"): options["executable_path"] = os.environ["PATCHDECK_CHROMIUM"]
                browser = pw.chromium.launch(**options)
                errors, request_urls = [], []
                def observe(page):
                    page.on("pageerror", lambda e: errors.append(str(e)))
                    page.on("request", lambda r: request_urls.append(r.url))
                    page.on("dialog", lambda d: d.accept())
                desktop = browser.new_context(viewport={"width":1360,"height":920},locale="en-US", accept_downloads=True)
                p = desktop.new_page(); observe(p)
                p.goto(url, wait_until="networkidle")
                assert_that(p.locator("#file-title").inner_text() == "src/store.js", "desktop demo opens")
                assert_that(p.locator("#files button").count() == 4, "four actual parsed demo files")
                assert_that(p.locator(".code tbody tr").count() == 14, "old/new/context rows shown")
                if os.getenv("PATCHDECK_SCREENSHOTS"):p.screenshot(path=str(ROOT/"docs/desktop.png"),full_page=True)
                p.locator("#changeonly").click()
                assert_that(p.locator(".code tbody tr").count()==7,"changes-only excludes context")
                p.locator("#hunk-select").select_option("1")
                assert_that("saved:" in p.locator(".code").inner_text(), "hunk switch")
                p.locator("#file-note").fill("Follow up with docs")
                p.locator(".hnote summary").click()
                p.get_by_role("textbox",name="Note for hunk 2").fill("Handle empty list")
                p.locator("#reviewed").click()
                p.locator("#filter").select_option("done")
                assert_that(p.locator("#files button").count()==1,"reviewed filter")
                p.locator("#lang").click()
                assert_that(p.locator("h1").inner_text()=="Разбор патча." and p.locator("#file-note").input_value()=="Follow up with docs","RU toggle preserves notes")
                p.locator("#export").click()
                with p.expect_download() as job:p.get_by_role("button",name="↓ JSON (.json)").click()
                download=job.value; dest=Path(temp)/download.suggested_filename;download.save_as(dest)
                r=json.loads(dest.read_text());assert_that(r["files"][0]["reviewed"] and r["files"][0]["notes"][0]["note"]=="Handle empty list","JSON export contains correct review data")
                assert_that("queue.sort" not in dest.read_text(),"source absent from default report")
                with p.expect_download() as job:p.get_by_role("button",name="↓ Markdown (.md)").click()
                md=Path(temp)/job.value.suggested_filename;job.value.save_as(md)
                assert_that("Follow up with docs" in md.read_text(),"Markdown download")
                p.keyboard.press("Escape");p.locator("#lang").click();p.locator("#import").click()
                p.locator("#paste").fill("not a patch");p.get_by_role("button",name="Review patch").click()
                assert_that(bool(p.get_by_role("alert").inner_text()) and p.locator("#file-note").input_value()=="Follow up with docs","bad import preserves session")
                p.locator("#paste").fill(PATCH);p.get_by_role("button",name="Review patch").click()
                assert_that(p.locator("#file-title").inner_text()=="invisible<demo>.txt" and p.locator("not-an-element").count()==0,"pasted content rendered as text")
                p.locator("#find").fill("not-a-file");assert_that(p.locator("#file-title").inner_text()=="Nothing selected","no search results has actionable feedback");p.get_by_role("button",name="Reset filters").click()
                p.locator("#import").click();p.locator("#choose-patch").set_input_files(str(ROOT/"examples/reading-list.diff"));p.get_by_role("button",name="Review patch").click()
                assert_that(p.locator("#source").inner_text()=="reading-list.diff","native file picker import")
                p.locator("#import").click();p.locator("#choose-patch").set_input_files(str(ROOT/"examples/reading-list.diff"));p.locator(".resume summary").click();p.locator("#choose-report").set_input_files(str(dest));p.get_by_role("button",name="Review patch").click()
                assert_that(p.locator("#file-note").input_value()=="Follow up with docs" and p.locator("#reviewed").get_attribute("aria-pressed")=="true","restore review JSON on matching patch")
                p.locator("#import").click();p.locator("#paste").fill(PATCH);p.locator(".resume summary").click();p.locator("#choose-report").set_input_files(str(dest));p.get_by_role("button",name="Review patch").click()
                assert_that("does not match" in p.get_by_role("alert").inner_text() and p.locator("#file-note").input_value()=="Follow up with docs","mismatched JSON rejected without loss");p.keyboard.press("Escape")
                p.get_by_role("button",name="docs/reading-list.md, renamed").click();assert_that("docs/backlog.md" in p.locator("#diff").inner_text(),"renamed path metadata")
                p.locator("#info").click()
                assert_that(not p.evaluate("navigator.serviceWorker.controller !== null"),"no worker until opt in")
                p.locator("#offline-action").click()
                p.get_by_text("Ready to reopen offline. You can also install from your browser menu.").wait_for(timeout=15000)
                assert_that(p.evaluate("navigator.serviceWorker.controller !== null"),"service worker controls only this subpath after opt in")
                names = p.evaluate("async () => { const names=await caches.keys();return Promise.all(names.map(async n=>[n,(await (await caches.open(n)).keys()).map(r=>new URL(r.url).pathname)])); }")
                assert_that(len(names)==1 and len(names[0][1])==12 and all(i.startswith("/apps/patchdeck/") for i in names[0][1]), "cache contains twelve scoped public files only")
                assert_that(all(not any(q in i for q in ["reading-list.diff","patchdeck-review","?"]) for i in names[0][1]),"no selected patch or review names cached")
                cdp = desktop.new_cdp_session(p)
                manifest = cdp.send("Page.getAppManifest")
                assert_that(not manifest["errors"] and json.loads(manifest["data"])["scope"]=="./","Chromium reads the install manifest")
                problems = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
                print("Chromium installability errors:", problems)
                assert_that(not problems,"no Chromium installability errors")
                p.keyboard.press("Escape")
                desktop.set_offline(True)
                p.get_by_role("button",name="src/store.js, modified").click()
                assert_that(p.locator("#diff .code").count()==1,"loaded app works with network offline")
                p.goto(url+"?lang=ru",wait_until="networkidle")
                assert_that(p.locator("#file-title").inner_text()=="src/store.js" and p.locator("h1").inner_text()=="Разбор патча.","offline navigation/reload of scoped language entry")
                assert_that(p.locator("#file-note").input_value()=="" and p.locator("#progress").inner_text()=="0 / 4","fresh offline app does not cache private notes or prior selections")
                p.locator("#import").click();p.locator("#paste").fill(PATCH);p.get_by_role("button",name="Разобрать патч").click()
                assert_that(p.locator("#file-title").inner_text()=="invisible<demo>.txt","fresh patch can be reviewed offline")
                p.locator("#info").click();p.locator("#offline-action").click();p.get_by_text("Офлайн-файлы удалены. Для завершения закрой вкладку.").wait_for()
                assert_that(p.evaluate("async () => (await caches.keys()).length===0"),"offline removal deletes only own shell cache")
                mobile=browser.new_context(viewport={"width":390,"height":844},device_scale_factor=1,locale="ru-RU",is_mobile=True,has_touch=True)
                m=mobile.new_page();observe(m);m.goto(url,wait_until="networkidle")
                assert_that(m.locator("h1").inner_text()=="Разбор патча.","RU browser locale")
                assert_that(m.evaluate("document.documentElement.scrollWidth===document.documentElement.clientWidth"),"mobile no page overflow")
                if os.getenv("PATCHDECK_SCREENSHOTS"):m.screenshot(path=str(ROOT/"docs/mobile.png"),full_page=True)
                m.get_by_role("button",name="tests/queue.test.js, добавлен").click()
                assert_that(m.locator("#file-title").inner_text()=="tests/queue.test.js","mobile touch navigation")
                m.locator("#import").click();m.locator("#paste").fill(PATCH);m.get_by_role("button",name="Разобрать патч").click()
                assert_that(m.locator("#source").inner_text()=="Патч из текста","mobile localized paste import")
                assert_that(not errors,"no unhandled browser exceptions: "+str(errors))
                assert_that(all(urlparse(x).netloc==urlparse(url).netloc or x.startswith("blob:") for x in request_urls),"no external request")
                browser.close()
        finally:server.terminate()
    print(f"{len(COUNTS)} browser checks passed")

if __name__=="__main__":run()
