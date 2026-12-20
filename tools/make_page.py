"""Build the web page that the mod opens: make_page.py <script> <output>"""
import os
import sys

script = open(sys.argv[1], encoding='utf8').read()
if '</script' in script:
    sys.exit('the script cannot contain a closing script tag')
os.makedirs(os.path.dirname(sys.argv[2]), exist_ok=True)
open(sys.argv[2], 'w', encoding='utf8', newline='\n').write(f'''<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Deadlock stats page</title>
<!-- Calculates player statistics for a Deadlock mod. It has nothing to show, because the mod opens it in a hidden panel. -->
<body style="background:#101214">
<script>
{script}</script>
''')
