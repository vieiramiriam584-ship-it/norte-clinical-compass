"""Real production CSS, synthetic workspace, no database or network access."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import shutil

bundle = Path(os.environ.get("JOURNAL_TEST_BUNDLE", "/tmp/journal-browser.js"))
output = Path(os.environ.get("JOURNAL_TEST_ARTIFACTS", "/tmp/journal-browser"))
output.mkdir(parents=True, exist_ok=True)
styles = next(Path(".output/public/assets").glob("styles-*.css"))

with sync_playwright() as pw:
    launch_options = {"headless": True, "args": ["--no-sandbox", "--disable-dev-shm-usage"]}
    executable = os.environ.get("JOURNAL_BROWSER_EXECUTABLE") or shutil.which("google-chrome") or shutil.which("chromium")
    if executable:
        launch_options["executable_path"] = executable
    browser = pw.chromium.launch(**launch_options)
    for theme in ["dark", "light"]:
        context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=1, timezone_id="America/Sao_Paulo", locale="pt-BR")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_content('<!doctype html><html lang="pt-BR" class="' + theme + '"><head><meta name="viewport" content="width=device-width,initial-scale=1"/></head><body><div id="root"></div></body></html>')
        page.add_style_tag(path=str(styles))
        page.add_script_tag(path=str(bundle))
        page.get_by_role("heading", name="Seu diário de humor").wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "overflow do diário"
        page.screenshot(path=str(output / (theme + "-diario.png")), full_page=True)
        page.get_by_role("button", name="Sono", exact=True).click()
        page.get_by_role("heading", name="Seu diário do sono").wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "overflow do sono"
        page.screenshot(path=str(output / (theme + "-sono.png")), full_page=True)
        for case in ["Basal", "Livre", "Após ajuste"]:
            page.get_by_role("button", name=case, exact=True).click()
            page.get_by_role("button", name="Registrar agora").click()
            dialog = page.get_by_role("dialog")
            dialog.wait_for()
            page.wait_for_timeout(260)  # Let the shared dialog opening transition settle.
            save = dialog.get_by_role("button", name="Salvar check-in", exact=True)
            footer = save.bounding_box()
            assert footer and footer["y"] >= 0 and footer["y"] + footer["height"] <= 844, (case, "salvar fora da tela", footer)
            assert dialog.evaluate("node => node.scrollWidth <= node.clientWidth + 1"), (case, "overflow horizontal")
            page.screenshot(path=str(output / (theme + "-" + case.lower().replace(" ", "-") + ".png")))
            score_title = "Panorama ao despertar" if case == "Basal" else "Sintomas e funcionamento"
            dialog.get_by_text(score_title, exact=True).click()
            score = dialog.get_by_label("Humor", exact=True)
            score.scroll_into_view_if_needed()
            score.fill("4.2")
            dialog.get_by_role("button", name="Escala 0–100", exact=True).click()
            assert score.input_value() == "42", "conversão da escala"
            footer_after = save.bounding_box()
            assert footer_after and abs(footer_after["y"] - footer["y"]) < 2, (case, "rodapé saiu ao rolar", footer, footer_after)
            save.click()
            dialog.wait_for(state="hidden")
            assert page.evaluate("journalWrites.at(-1).payload.scores.humor === 42"), "nota gravada incorreta"
            page.locator("[data-sonner-toast]").wait_for(state="hidden", timeout=6500)
        assert not errors, errors
        print(theme, "diário/sono e 3 check-ins: sem overflow, rodapé fixo, conversão explícita e gravação sintética aprovados", flush=True)
        context.close()
    browser.close()
