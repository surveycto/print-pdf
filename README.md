# Print PDF

![Print PDF Screenshot](extras/print-pdf-screenshot.png)

## Description

This field plug-in allows users to generate and download PDF documents from SurveyCTO form content. The plug-in provides a user-friendly interface with options to preview the PDF before downloading, making it perfect for creating printable reports, certificates, or form submissions directly from your SurveyCTO forms.

[![Download now](extras/download-button.png)](https://github.com/surveycto/print-pdf/raw/main/print-pdf.fieldplugin.zip)

### Features

1. Generate PDF documents from form content
2. Preview PDF before downloading
3. Customize page margins
4. Set custom filename for the downloaded PDF
5. Choose paper size (A4, letter, etc.)
6. Select orientation (portrait or landscape)

## How to use

### Getting started

**To use this plug-in as-is**

1. Download the [sample form](https://github.com/surveycto/print-pdf/raw/refs/heads/main/extras/sample-form/Print%20PDF%20Sample%20Form.xlsx) from this repo and upload it to your SurveyCTO server.
2. Download the [print-pdf.fieldplugin.zip](https://github.com/surveycto/print-pdf/raw/main/print-pdf.fieldplugin.zip) file from this repo, and attach it to the sample form on your SurveyCTO server.

### Parameters

| Parameter key | Parameter value |
| ------------- | --------------- |
| `content` | The HTML content to be converted to PDF. This can include form field references with dynamic values. The plug-in sanitizes the HTML defensively (strips `<script>`, event handlers, `javascript:` URLs, etc.). |
| `marginslr` (Optional)| Left and right margins in millimeters. Default is 10mm if not specified. Clamped to 0–100. |
| `marginstb` (Optional)| Top and bottom margins in millimeters. Default is 15mm if not specified. Clamped to 0–100. |
| `filename` (Optional)| The name of the downloaded PDF file. Default is "document.pdf". The plug-in strips any character outside `A–Z a–z 0–9 . _ - space` and caps length at 100; `.pdf` is appended if missing. |
| `paperSize` (Optional)| The paper size for the PDF. Allowed values: `a3`, `a4`, `a5`, `letter`, `legal`, `tabloid`. Default is `a4`. |
| `orientation` (Optional)| The orientation of the PDF. Options are "portrait" or "landscape". Default is "portrait" if not specified. |
| `styleSections` (Optional)| When `1`/`true`, the plug-in restyles each `<section>` inside the content with a gray boxed look (the legacy 1.0.5 behavior) and strips border/box-shadow/background from the outer container. Default is `false`; author-supplied HTML/CSS is passed through unchanged. |
| `previewLabel` (Optional)| Override the **Preview** button label for localization. Default `Preview`. |
| `downloadLabel` (Optional)| Override the **Download** button label. Default `Download`. |
| `closeLabel` (Optional)| Override the modal **Close** button label. Default `Close`. |
| `previewTitle` (Optional)| Override the modal title. Default `PDF Preview`. |
| `generatingLabel` (Optional)| Label shown on the active button while a download is generating. Default `Generating…`. |
| `preparingLabel` (Optional)| Label shown on the active button while the preview is being prepared. Default `Preparing preview…`. |
| `readonlyLabel` (Optional)| Inline message shown when the field is read-only. Default explains buttons are disabled. |
| `hintLabel` (Optional)| Initial hint shown above the buttons before any action. Default suggests using Preview first. |
| `unsupportedPlatformLabel` (Optional)| Inline message shown inside SurveyCTO Collect (Android/iOS), where PDF generation is not supported. Default asks the enumerator to open the form in a web browser. |
| `previewTooltip` (Optional)| `title` tooltip on the Preview button. Default `Preview the PDF before downloading`. |
| `downloadTooltip` (Optional)| `title` tooltip on the Download button. Default `Generate and download the PDF`. |
| `closeAriaLabel` (Optional)| `aria-label` on the modal × close button (announced by screen readers). Default `Close preview`. |
| `actionsAriaLabel` (Optional)| `aria-label` on the button group containing Preview/Download (announced by screen readers). Default `PDF actions`. |

### Example

To create a PDF with custom margins, filename, and paper size, the following would be placed in the appearance column of the spreadsheet form definition:

```
custom-print-pdf(content=${report_content}, marginslr=15, marginstb=20, filename='Patient_Report.pdf', paperSize='letter', orientation='portrait', styleSections=1)
```

Where `${report_content}` is a field reference containing the HTML content to be converted to PDF.

### HTML Content Formatting Tips

For best results when formatting your HTML content for PDF conversion:

> **Tip:** If you're struggling to create the HTML, consider using a large language model (like ChatGPT, Claude, or Gemini) to help generate the HTML structure and styling you need.

1. Use section elements (`<section>`) to organize content into logical groups
2. Use headings (`<h1>`, `<h2>`, etc.) to structure your document
3. Avoid fixed-width containers that might exceed page width
4. Use inline CSS for styling rather than external stylesheets
5. Keep image sizes reasonable to ensure they fit within page dimensions
6. **Control page breaks** using CSS properties:
   - Force a new page: `<section style="page-break-before: always; break-before: page;">`
   - Prevent page breaks within content: `<div style="page-break-inside: avoid; break-inside: avoid;">`
   - Avoid page breaks after headings: `<h4 style="page-break-after: avoid; break-after: avoid;">`

#### Page Break Examples

```html
<!-- Start this section on a new page -->
<section style="page-break-before: always; break-before: page;">
    <h4>Training Modules Completed</h4>
    <!-- Section content -->
</section>

<!-- Keep this content together on the same page -->
<div style="page-break-inside: avoid; break-inside: avoid;">
    <h4>Important Information</h4>
    <p>This content will not be split across pages</p>
</div>
```

**Note**: The plugin uses both modern (`break-before`, `break-inside`) and legacy (`page-break-before`, `page-break-inside`) CSS properties for maximum browser compatibility.

### Default SurveyCTO feature support

| Feature / Property | Support |
| ------------------ | ------- |
| Supported field type(s) | `text` |
| Default values | Yes |
| Constraint message | Uses default behavior |
| Required message | Uses default behavior, but see note below |
| media:image | Yes |
| media:audio | Yes |
| media:video | Yes |
| `show-formatted` appearance | No |
| Read-only | Yes; buttons are disabled when the field is read-only |

### Platform support

**Web only.** The plug-in is optimized for SurveyCTO web forms (desktop and
mobile browsers). Browser download APIs are silently broken inside SurveyCTO
Collect's Android and iOS WebViews, and there is no reliable workaround that
delivers a PDF to the user from inside Collect, so as of v2.0.0 the plug-in
no longer attempts that path.

| Platform | Behavior |
| -------- | -------- |
| Web form (any browser, desktop or mobile) | Full functionality. The PDF previews in an in-form modal and downloads to the browser's normal download location via the standard blob/`<a download>` mechanism. |
| SurveyCTO Collect (Android) | Buttons are disabled and an inline notice asks the enumerator to open the form in a web browser. |
| SurveyCTO Collect (iOS) | Buttons are disabled and an inline notice asks the enumerator to open the form in a web browser. |

If you need offline PDF generation inside Collect, this plug-in is not the
right tool; consider generating the PDF server-side from submitted form
data instead.

### Stored answer (audit log)

The plug-in keeps an append-only audit log in the field's answer. Every
download attempt, successful or not, appends one timestamped line to
`CURRENT_ANSWER`. For example, a single respondent might end up with:

```
[27/04/2026 11:04:12] consent_form.pdf - downloaded
[27/04/2026 11:09:02] consent_form.pdf - download failed (canvas tainted)
```

This means:

- Downstream fields can branch on whether *any* attempt was made (`relevance = ${pdf_field} != ''`).
- `required: yes` passes after the first attempt (success or failure; adjust validation in the form if you need stricter behavior).
- For server-side workflows you can parse the log per line to confirm a successful download occurred.

Previewing the PDF in the in-form modal does **not** write to the audit log.

### `appearance` token

The `custom-<name>` token is driven by the **filename stem of the
`.fieldplugin.zip`** (`print-pdf.fieldplugin.zip` → `custom-print-pdf`),
*not* by `manifest.name`. Renaming the zip will change the appearance token.

## More resources

* **Sample form**  
  [Download sample form](https://github.com/surveycto/print-pdf/raw/refs/heads/main/extras/sample-form/Print%20PDF%20Sample%20Form.xlsx)

* **Developer documentation**  
  Instructions and resources for developing your own field plug-ins.  
  [https://github.com/surveycto/Field-plug-in-resources](https://github.com/surveycto/Field-plug-in-resources)

* **User documentation**  
  How to get started using field plug-ins in your SurveyCTO form.  
  [https://docs.surveycto.com/02-designing-forms/03-advanced-topics/06.using-field-plug-ins.html](https://docs.surveycto.com/02-designing-forms/03-advanced-topics/06.using-field-plug-ins.html)