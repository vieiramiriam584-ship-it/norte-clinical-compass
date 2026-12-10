from playwright.sync_api import sync_playwright, Error
from pathlib import Path
import os
import shutil
bundle=Path(os.environ["CURVE_TEST_BUNDLE"])
output=Path(os.environ["CURVE_TEST_ARTIFACTS"])
output.mkdir(parents=True,exist_ok=True)
styles=next(Path(".output/public/assets").glob("styles-*.css"))
with sync_playwright() as pw:
    launch={"headless":True,"args":["--no-sandbox","--disable-dev-shm-usage"]}
    executable=os.environ.get("CHART_BROWSER_EXECUTABLE") or shutil.which("google-chrome") or shutil.which("chromium")
    try:
        browser=pw.chromium.launch(executable_path=executable,**launch)
    except Error:
        # Some local environments expose an OS wrapper without its browser binary.
        # CI normally uses its installed Chrome; an installed Playwright browser is a fallback.
        if not Path(pw.chromium.executable_path).is_file():
            raise
        browser=pw.chromium.launch(executable_path=pw.chromium.executable_path,**launch)
    def ready(page):
        page.set_content('<!doctype html><html lang="pt-BR" class="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div></body></html>')
        page.add_style_tag(path=str(styles))
        page.add_script_tag(path=str(bundle))
        page.get_by_role("slider",name="Horário da janela clínica").wait_for()
        page.get_by_role("slider",name="Explorar a linha do tempo diária").wait_for()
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
        study=page.locator('g[data-dose="s5"] polyline[data-study-series="systolic"]')
        ys=[float(point.split(",")[1]) for point in study.get_attribute("points").split()]
        assert len(ys)==3 and ys[0]<ys[2]<ys[1]
        assert page.get_by_role("figure",name="Pressão arterial média no estudo da clonidina").is_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        summary=page.get_by_role("region",name="Tomadas ativas")
        assert summary.is_visible()
        assert summary.get_by_text("Tolerância · não registrada",exact=True).count()>0
        page.screenshot(path=str(output / ("summary-mobile.png" if mobile else "summary-desktop.png")))
        page.get_by_role("button",name="Detalhes do gráfico").click()
        assert page.get_by_role("button",name="Dia",exact=True).get_attribute("aria-pressed")=="true"
        # Six substances, 12 regular doses, one oral redose and two nasal doses.
        assert page.locator("g[data-series]").count()==15
        assert page.locator('g[data-curve-layer="pk"]').count()==3
        assert page.locator('g[data-curve-layer="effects"]').count()==12
        for layer in ["effects","pk"]:
            for segment in ["past","projection"]:
                assert page.locator(f'g[data-curve-layer="{layer}"] path[data-timeline-part="{segment}"]').count()>0
        assert page.locator('[data-dose-marker="daily-2-nasal"]').count()==1
        assert page.get_by_role("button",name="Metilfenidato IR Intranasal · Ref. comunitária 2",exact=True).count()==1
        assert page.get_by_role("link",name="Fonte: PsychonautWiki/Journal",exact=True).count()==1
        page.get_by_role("button",name="Efeitos",exact=True).click()
        nasal=page.get_by_role("article").filter(has_text="Intranasal")
        reading=nasal.get_by_label("Leitura desta tomada")
        assert reading.get_by_label("Percentual do pico desta tomada").inner_text()=="0%"
        assert "2 min após a tomada" in reading.inner_text()
        assert "90%" in nasal.get_by_label("Leitura conjunta do gráfico").inner_text()
        page.get_by_label("Inspecionar tomada",exact=True).select_option("daily-2-nasal-prior")
        assert reading.get_by_label("Percentual do pico desta tomada").inner_text()=="90%"
        assert page.locator('[data-selected-dose="daily-2-nasal-prior"]').count()==1
        page.get_by_label("Inspecionar tomada",exact=True).select_option("")
        detail=page.get_by_text("Tempos e limites desta referência",exact=True)
        detail.click()
        assert detail.locator("xpath=..").get_by_text("170–345 min",exact=False).is_visible()
        detail.click()
        page.get_by_role("button",name="Dia",exact=True).click()
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=str(output / ("day-mobile.png" if mobile else "day-desktop.png")))
        for title in ["Explorar a linha do tempo diária","Horário da janela clínica","Explorar exposição de Metadona"]:
            plot=page.get_by_role("slider",name=title,exact=True)
            container=plot.locator("xpath=ancestor::section[1]")
            # The new daily landing opens at 24 h, while "Ver tudo" is the complete
            # temporal extent. Use that extent as the reset baseline for gestures.
            if title=="Explorar a linha do tempo diária":
                container.get_by_role("button",name="Ver tudo").click()
            plot.scroll_into_view_if_needed()
            page.wait_for_timeout(80)
            b=plot.bounding_box()
            content=plot.locator("[data-timeline-content]")
            inner=content.bounding_box() if content.count() else b
            l,r=inner['x']+0.25*inner['width'],inner['x']+0.75*inner['width']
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
        page.get_by_role("button",name="Sobrepor medicamentos").click()
        assert page.locator("g[data-dose]").count()==6
        page.get_by_role("button",name="Separar medicamentos").click()
        daily=page.locator('section[aria-label="Linha do tempo diária"]')
        daily.get_by_role("button",name="24 h",exact=True).click()
        daily.get_by_role("button",name="Exposição PK",exact=True).click()
        daily.get_by_text("Comparação, referências e modelos",exact=True).click()
        assert daily.get_by_role("checkbox",name="Soma PK estimada · hipótese linear").is_checked()
        assert page.locator("g[data-series]").count()==6
        daily.get_by_role("checkbox",name="Comparar com ontem no mesmo horário").check()
        assert page.locator('path[data-timeline-part="yesterday"]').count()==6
        # Yesterday's larger reference doses must fit the same axis, not be clipped.
        comparison_y=page.locator('path[data-timeline-part="yesterday"]').evaluate_all("nodes => nodes.map(n => n.getBBox().y)")
        assert all(y>=17.9 for y in comparison_y),comparison_y
        daily.get_by_role("combobox",name="Escala PK",exact=True).select_option("window")
        assert daily.get_by_role("checkbox",name="Comparar com ontem no mesmo horário").is_disabled()
        assert page.locator('path[data-timeline-part="yesterday"]').count()==0
        daily.get_by_role("combobox",name="Escala PK",exact=True).select_option("fixed")
        daily.get_by_text("Comparação, referências e modelos",exact=True).click()
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(output / ("pk-mobile.png" if mobile else "pk-desktop.png")))
        daily.get_by_role("button",name="Observações",exact=True).click()
        assert daily.get_by_role("slider").count()==0
        assert daily.get_by_text("Foco relatado",exact=True).count()==1
        daily.get_by_role("button",name="Efeitos",exact=True).click()
        assert page.locator("g[data-series]").count()==6
        assert not errors,errors
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(output / ("mobile.png" if mobile else "desktop.png")))
        page.evaluate("document.documentElement.classList.remove('light')")
        page.wait_for_timeout(200)
        page.screenshot(path=str(output / ("mobile-dark.png" if mobile else "desktop-dark.png")))
        daily.get_by_role("button",name="Exposição PK",exact=True).click()
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(output / ("pk-mobile-dark.png" if mobile else "pk-desktop-dark.png")))
        return results
    for mobile in [False,True]:
        ctx=browser.new_context(viewport={"width":390 if mobile else 1060,"height":860},has_touch=mobile,is_mobile=mobile,device_scale_factor=1,timezone_id="America/Sao_Paulo")
        print("mobile" if mobile else "desktop",check(ctx.new_page(),mobile),flush=True)
        ctx.close()
    browser.close()
