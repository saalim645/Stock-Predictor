/**
 * Shared System Report PDF Exporter
 * Uses jsPDF + jsPDF-AutoTable (with embedded Plotly chart PNG) when available,
 * and falls back cleanly to POST /export-pdf pure-Python PDF generation.
 */
async function downloadSystemReportPdf({
  filename = "stockcast_system_report.pdf",
  reportTitle = "StockCast Studio — System Report",
  subtitle = "",
  chartEl = null,
  kpis = [],
  tables = [],
  fallbackSections = []
}) {
  const collegeName = "Jaihind Institute of Management and Research";
  const studentMeta = "Class: FYMCA  |  Student: Mohammad Saalim Mujahid Khan  |  Roll No: 129";
  const generatedAt = new Date().toLocaleString();

  // Try rich client-side jsPDF first
  if (window.jspdf && window.jspdf.jsPDF) {
    try {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 38;
      let cursorY = 38;

      // Header Banner
      doc.setFillColor(31, 35, 40);
      doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 76, 8, 8, "F");

      doc.setFillColor(255, 94, 36);
      doc.rect(margin, cursorY, 5, 76, "F");

      doc.setTextColor(255, 138, 76);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(collegeName.toUpperCase(), margin + 16, cursorY + 20);

      doc.setTextColor(240, 243, 247);
      doc.setFontSize(15);
      doc.text(reportTitle, margin + 16, cursorY + 41);

      doc.setTextColor(175, 184, 196);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(studentMeta, margin + 16, cursorY + 57);
      doc.text(`Generated: ${generatedAt}${subtitle ? "  |  " + subtitle : ""}`, margin + 16, cursorY + 69);

      cursorY += 94;

      // KPI Summary Cards Grid (2 columns)
      if (kpis.length > 0) {
        const colGap = 12;
        const boxW = (pageWidth - margin * 2 - colGap) / 2;
        const boxH = 42;

        kpis.forEach((item, idx) => {
          const col = idx % 2;
          if (idx > 0 && col === 0) cursorY += boxH + 10;

          if (cursorY + boxH > pageHeight - 50) {
            doc.addPage();
            cursorY = 40;
          }

          const x = margin + col * (boxW + colGap);
          doc.setFillColor(245, 247, 250);
          doc.setDrawColor(218, 224, 232);
          doc.roundedRect(x, cursorY, boxW, boxH, 5, 5, "FD");

          doc.setFont("helvetica", "bold");
          doc.setFontSize(7.5);
          doc.setTextColor(100, 110, 122);
          doc.text(String(item.label).toUpperCase(), x + 10, cursorY + 15);

          doc.setFont("courier", "bold");
          doc.setFontSize(11.5);
          doc.setTextColor(26, 30, 36);
          doc.text(String(item.value).replace(/₹/g, "INR "), x + 10, cursorY + 32);
        });

        cursorY += boxH + 18;
      }

      // Embedded Chart Snapshot
      if (chartEl && window.Plotly && chartEl.data && chartEl.data.length > 0) {
        try {
          const imgData = await Plotly.toImage(chartEl, {
            format: "png",
            width: 960,
            height: 440,
            scale: 1.5
          });
          const imgW = pageWidth - margin * 2;
          const imgH = imgW * (440 / 960);

          if (cursorY + imgH + 24 > pageHeight - 40) {
            doc.addPage();
            cursorY = 40;
          }

          doc.setFont("helvetica", "bold");
          doc.setFontSize(10.5);
          doc.setTextColor(31, 35, 40);
          doc.text("Market & Forecast Chart Snapshot", margin, cursorY);
          cursorY += 8;

          doc.setFillColor(22, 25, 30);
          doc.roundedRect(margin, cursorY, imgW, imgH, 6, 6, "F");
          doc.addImage(imgData, "PNG", margin, cursorY, imgW, imgH);
          cursorY += imgH + 18;
        } catch (chartErr) {
          console.warn("Chart snapshot skipped:", chartErr);
        }
      }

      // Data Tables
      for (const tbl of tables) {
        if (!tbl.rows || tbl.rows.length === 0) continue;

        if (cursorY + 70 > pageHeight - 40) {
          doc.addPage();
          cursorY = 40;
        }

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(31, 35, 40);
        doc.text(tbl.title, margin, cursorY);
        cursorY += 8;

        const cleanRows = tbl.rows.map((r) =>
          r.map((cell) => String(cell).replace(/₹/g, "INR "))
        );

        if (typeof doc.autoTable === "function") {
          doc.autoTable({
            startY: cursorY,
            head: [tbl.headers],
            body: cleanRows,
            margin: { left: margin, right: margin },
            styles: {
              font: "courier",
              fontSize: 8.5,
              cellPadding: 5,
              textColor: [30, 35, 42]
            },
            headStyles: {
              fillColor: [38, 43, 49],
              textColor: [255, 138, 76],
              font: "helvetica",
              fontStyle: "bold"
            },
            alternateRowStyles: { fillColor: [246, 248, 250] }
          });
          cursorY = doc.lastAutoTable.finalY + 18;
        }
      }

      // Footer page numbers
      const pageCount = doc.internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(125, 134, 145);
        doc.text(
          `${collegeName}  •  FYMCA Roll No 129  •  Page ${i} of ${pageCount}`,
          margin,
          pageHeight - 20
        );
      }

      doc.save(filename);
      return true;
    } catch (err) {
      console.warn("jsPDF export failed, using server fallback:", err);
    }
  }

  // Server-side pure-Python PDF fallback
  const res = await fetch("/export-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: reportTitle,
      filename,
      sections: fallbackSections
    })
  });

  if (!res.ok) {
    throw new Error("Could not generate PDF report.");
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}
