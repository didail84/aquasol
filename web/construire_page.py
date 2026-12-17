#!/usr/bin/env python3
# Assemble la page Claude d'AquaSol à partir des sources de l'application de bureau.
import base64, pathlib, re
R = pathlib.Path(__file__).resolve().parent.parent
app = R / "app"
icone = base64.b64encode((R / "build" / "icon.png").read_bytes()).decode()
index = (app / "index.html").read_text()
corps = index[index.index("<body>") + 6:index.index("<script")]
corps = corps.replace('src="../build/icon.png"', f'src="data:image/png;base64,{icone}"')
corps = corps.replace('<main id="contenu"></main>', '<main id="contenu"><div class="carte vide-msg">Chargement des chantiers…</div></main>')
css = (app / "lib" / "leaflet" / "leaflet.css").read_text() + "\n" + (app / "style.css").read_text() + "\n" + (app / "socle" / "socle.css").read_text()
css += """
body { height: 100%; background: var(--fond); color: var(--texte); }
html { height: 100%; }
"""
page = f"""<title>AquaSol</title>
<style>
{css}
</style>
{corps}
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"></script>
<script>
{(R / "web" / "adaptateur-page.js").read_text()}
</script>
<script>
{(app / "normes.js").read_text()}
</script>
<script>
{(app / "app.js").read_text()}
</script>
""" + "".join(f"<script>\n{(app / f).read_text()}\n</script>\n" for f in ["lib/qrcode.js", "evo/commun.js", "evo/terrain.js", "evo/documents.js", "evo/pilotage.js", "evo/ia.js", "lib/leaflet/leaflet.js", "lib/france-departements.js", "evo2/donnees.js", "evo2/carte.js", "evo2/echanges.js", "evo2/terrain2.js", "evo2/gestion.js", "evo/demarrage.js", "evo2/exemples.js", "socle/socle.js", "socle/hote-aquasol.js", "evo3/sources.js"])
(R / "web" / "AquaSol.html").write_text(page)
print("ok", len(page))
