import type { Page } from '@playwright/test';

/** PNG de una firma de prueba dibujada en un canvas del propio navegador. */
export async function pngFirma(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 90;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#123';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(15, 60);
    g.bezierCurveTo(60, 5, 90, 85, 130, 35);
    g.bezierCurveTo(160, 10, 190, 75, 225, 30);
    g.stroke();
    return c.toDataURL('image/png');
  });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}
