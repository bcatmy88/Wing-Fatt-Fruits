import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

/**
 * Exports a DOM node to a crisp 2x PNG download.
 * Uses skipFonts: true to avoid cross-origin stylesheet SecurityErrors.
 */
export async function exportElementToPng(
  element: HTMLElement,
  filename: string
): Promise<void> {
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`;
  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: '#FFFFFF',
    cacheBust: false,
    skipFonts: true,
    width: element.scrollWidth,
    height: element.scrollHeight,
    style: {
      transform: 'none',
      transformOrigin: 'top left',
    },
  });

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Exports a DOM element to a crisp A4 portrait PDF file.
 * Renders at 2x resolution without transform scaling.
 */
export async function exportElementToPdf(
  element: HTMLElement,
  filename: string
): Promise<void> {
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;

  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor: '#FFFFFF',
    cacheBust: false,
    skipFonts: true,
    width: element.scrollWidth,
    height: element.scrollHeight,
    style: {
      transform: 'none',
      transformOrigin: 'top left',
    },
  });

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Failed to load rendered report image'));
    img.src = dataUrl;
  });

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const printableWidth = pageWidth - margin * 2;
  const printableHeight = pageHeight - margin * 2;

  const imgHeightMm = (img.height * printableWidth) / img.width;

  // Fit single A4 cleanly if slightly taller than one page
  if (imgHeightMm > printableHeight && imgHeightMm <= printableHeight * 1.2) {
    const scale = printableHeight / imgHeightMm;
    const fittedW = printableWidth * scale;
    const offsetX = (pageWidth - fittedW) / 2;
    pdf.addImage(dataUrl, 'PNG', offsetX, margin, fittedW, printableHeight);
  } else {
    let heightLeft = imgHeightMm;
    let positionY = margin;
    pdf.addImage(dataUrl, 'PNG', margin, positionY, printableWidth, imgHeightMm);
    heightLeft -= printableHeight;

    while (heightLeft > 0.5) {
      positionY = heightLeft - imgHeightMm + margin;
      pdf.addPage();
      pdf.addImage(dataUrl, 'PNG', margin, positionY, printableWidth, imgHeightMm);
      heightLeft -= printableHeight;
    }
  }

  pdf.save(safeName);
}
