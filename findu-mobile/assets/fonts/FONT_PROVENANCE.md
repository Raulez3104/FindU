# Fuentes locales de Spec 019 v11

## Inter

- **Histórico v10, no activo en v11:** los cuatro TTF añadidos por la implementación v10 fueron retirados en v11 para restaurar la tipografía del sistema. Se conserva `LICENSE-Inter.txt` y este registro histórico; ningún código v11 requiere esos archivos.
- Hashes históricos v10:
  - `Inter-Regular.ttf`: `B37284B5701B6B168DFC770AA1A4AC492106422FD3BA76BC7641E37434E8019C`
  - `Inter-Medium.ttf`: `8C883F63B2C4157D997319F2C8BC6995ED4357EF371940D31CA159004A4AAE63`
  - `Inter-SemiBold.ttf`: `1B08E7FC267A5C7E1D614100F604B83E7E8A0BE241F0F288FAA2B3AC93A683BA`
  - `Inter-Bold.ttf`: `E7A1AAF7EDA9F2FAD4131725FA556265EC75CA7B2D756260173A040363E8D4F7`

## Material Symbols Outlined

- Fuente: Google Material Symbols Outlined, distribución oficial `google/material-design-icons`.
- Archivo: `MaterialSymbolsOutlined_400_FILL0.ttf`.
- Licencia: Apache License 2.0, incluida en `LICENSE-MaterialSymbols.txt`.
- Descarga estática oficial desde Google Fonts CSS2 API:
  `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0`
- Codepoints oficiales: `MaterialSymbolsOutlined.codepoints`, repositorio `google/material-design-icons`.
- SHA-256: `38719295B477DFFC15B782FCB1A73CF72ED1C44AB3422BB1920BF6E146A8CE41`
- Inspección binaria local: cabecera TrueType válida, tablas `name`, `head`, `maxp`, `OS/2`; sin tabla `fvar` (instancia estática, no variable).

## Material Symbols Outlined FILL 1 — Spec 021

- Archivo: `MaterialSymbolsOutlined_400_FILL1.ttf`.
- Fuente oficial: Google Fonts CSS2 API, variante estática `opsz 24 / wght 400 / FILL 1 / GRAD 0`:
  `https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,1,0`
- Descarga del binario indicada por el CSS2 API con `User-Agent: Mozilla/5.0 (TrueType)`.
- Licencia: Apache License 2.0 (`LICENSE-MaterialSymbols.txt`).
- SHA-256: `88EE2647FD94AB9AFF04A5DD2441E4BE2A5A8BF1CE8B8BB784463722120F54B1`.
- Inspección binaria local: cabecera TrueType `00010000`, sin tabla `fvar`; fuente estática.
