"""Smoke-test the generated homepage with the runner's installed Chrome."""

import html
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

CHECK = """
<script>
function checkPage() {
  const choose = (selector, value) => {
    const control = document.querySelector(selector);
    control.value = value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  };
  if (document.querySelectorAll('#atlas path').length !== 77) throw Error('districts');
  if (document.body.scrollWidth > innerWidth) throw Error('horizontal overflow');
  document.querySelector('path[data-id="NP0327"]').dispatchEvent(
    new MouseEvent('click', { bubbles: true })
  );
  choose('[data-size="9"]', 'NP0327101');
  if (document.querySelector('output').textContent !== '90.5%') throw Error('city');
  const field = document.querySelector('#search');
  field.value = 'Simkot';
  field.dispatchEvent(new Event('input'));
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  if (!document.querySelector('h1').textContent.includes('Simkot')) throw Error('search');
  choose('#chooser', '1');
  document.querySelector('#switch').click();
  if (document.querySelectorAll('tbody tr').length !== 2) throw Error('history');
  if (document.body.scrollWidth > innerWidth) throw Error('local overflow');
  window.top.document.title = 'Verified ' + innerWidth;
}
checkPage();
</script>
"""

if __name__ == "__main__":
    chrome = shutil.which("google-chrome") or shutil.which("chromium")
    if not chrome:
        raise RuntimeError("Chrome required")
    content = Path("warehouse/home-preview.html").read_text()
    with TemporaryDirectory() as tmp:
        page = Path(tmp) / "check.html"
        body = html.escape(content.replace("</html>", CHECK + "</html>"))
        for width in (375, 1440):
            page.write_text(
                f'<title>Testing</title><iframe width="{width}" height="900" '
                f'srcdoc="{body}"></iframe>'
            )
            result = subprocess.run(
                [
                    chrome, "--headless", "--no-sandbox", "--disable-gpu",
                    f"--user-data-dir={tmp}/chrome", f"--window-size={width},900",
                    "--dump-dom", page.as_uri(),
                ],
                check=True, capture_output=True, text=True, timeout=45,
            )
            if f"<title>Verified {width}</title>" not in result.stdout:
                raise RuntimeError(f"Preview failed at {width}px: {result.stderr[-500:]}")
            print(result.stdout.split("<title>")[1].split("</title>")[0])
