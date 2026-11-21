from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import shutil
bundle=Path(os.environ["CURVE_TEST_BUNDLE"])
output=Path(os.environ["CURVE_TEST_ARTIFACTS"])
output.mkdir(parents=True,exist_ok=True)
styles=next(Path(".output/public/assets").glob("styles-*.css"))
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which("google-chrome") or shutil.which("chromium"),headless=True,args=["--no-sandbox","--disable-dev-shm-usage"])
    def ready(page):
        page.set_content('<!doctype html><html lang="pt-BR" class="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div></body></html>')
        page.add_style_tag(path=str(styles))
        page.add_script_tag(path=str(bundle))
        page.get_by_role("slider",name="Horário da janela clínica").wait_for()
    def bounds(plot):
        return [float(plot.get_attribute(a)) for a in ["aria-valuemin","aria-valuemax"]]
    def span(r):
        return r[1]-r[0]
    def check(page,mobile=False):
        errors=[]
        page.on("pageerror",lambda err: errors.append(str(err)))
        ready(page)
        results=[]
        assert page.locator("g[data-dose]").count()==6
        assert page.locator("g[data-medication]").count()==5
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        for title in ["Horário da janela clínica","Explorar exposição de Metadona"]:
            plot=page.get_by_role("slider",name=title,exact=True)
            plot.scroll_into_view_if_needed()
            page.wait_for_timeout(80)
            b=plot.bounding_box()
            l,r=b['x']+0.25*b['width'],b['x']+0.75*b['width']
            cx=(r+l)/2
            cy=b['y']+0.51*b['height']
            original=bounds(plot)
            selected=page.get_by_test_id("selected").inner_text()
            if mobile:
                cdp=page.context.new_cdp_session(page)
                def event(typ,points):
                    cdp.send("Input.dispatchTouchEvent",{"type":typ,"touchPoints":[{"x":x,"y":cy,"id":index} for index,x in enumerate(points)]})
                    page.wait_for_timeout(35)
                event("touchStart",[cx-24,cx+24])
                event("touchMove",[cx-42,cx+42])
                event("touchMove",[cx-58,cx+58])
                event("touchEnd",[]);page.wait_for_timeout(50)
            else:
                page.mouse.move(cx,cy);page.mouse.wheel(0,-230);page.wait_for_timeout(120)
            zoomed=bounds(plot)
            assert span(zoomed)<span(original)*.8,(title,original,zoomed)
            assert abs(sum(zoomed)/2-sum(original)/2)<span(original)*.02,(original,zoomed)
            if mobile:
                event("touchStart",[cx]);event("touchMove",[cx+15]);event("touchMove",[cx+50]);event("touchEnd",[])
            else:
                page.mouse.move(cx,cy);page.mouse.down();page.mouse.move(cx+50,cy,steps=5);page.mouse.up()
            page.wait_for_timeout(80)
            panned=bounds(plot)
            assert panned[0]<zoomed[0] and abs(span(panned)-span(zoomed))<20,(title,zoomed,panned)
            assert selected==page.get_by_test_id("selected").inner_text(),("arraste fixou um horário",title)
            container=plot.locator("xpath=ancestor::section[1]")
            container.get_by_role("button",name="Ver tudo").click();page.wait_for_timeout(80)
            assert bounds(plot)==original,(title,original,bounds(plot))
            if mobile:
                plot.tap(position={"x":b['width']*.55,"y":b['height']*.5})
            else:
                plot.click(position={"x":b['width']*.55,"y":b['height']*.5})
            assert page.get_by_test_id("selected").inner_text()!=selected,title+" sem leitura após o toque"
            results.append((title,round(span(original)/3600000,1),round(span(zoomed)/3600000,1)))
        page.get_by_role("combobox",name="Tomada",exact=True).select_option("s4")
        assert page.locator("g[data-dose]").count()==1
        assert page.locator("g[data-dose]").first.get_attribute("data-dose")=="s4"
        page.get_by_role("combobox",name="Tomada",exact=True).select_option("")
        page.get_by_role("button",name="Separar medicamentos").click()
        assert page.locator("g[data-dose]").count()==6
        page.get_by_role("button",name="Sobrepor medicamentos").click()
        assert not errors,errors
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=str(output / ("mobile.png" if mobile else "desktop.png")))
        return results
    for mobile in [False,True]:
        ctx=browser.new_context(viewport={"width":390 if mobile else 1060,"height":860},has_touch=mobile,is_mobile=mobile,device_scale_factor=1,timezone_id="America/Sao_Paulo")
        print("mobile" if mobile else "desktop",check(ctx.new_page(),mobile),flush=True)
        ctx.close()
    browser.close()
