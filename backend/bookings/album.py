from io import BytesIO
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
from .models import Photo


def render_pdf(event):
    buf = BytesIO()
    pdf = Canvas(buf, pagesize=(560, 660))
    pdf.setTitle(event.title)
    pdf.setFillColorRGB(.72, .71, .95)
    pdf.rect(0, 0, 560, 660, fill=1, stroke=0)
    pdf.setFillColorRGB(.14, .15, .22)
    size = min(32, 490 / max(1, pdf.stringWidth(event.title, 'Helvetica-Bold', 1)))
    pdf.setFont('Helvetica-Bold', size)
    pdf.drawCentredString(280, 550, event.title)
    pdf.drawImage(str(Path(__file__).with_name('camera.png')), 20, 94, 520, 390)
    pdf.setFont('Helvetica', 16)
    pdf.drawCentredString(280, 62, event.date.strftime('%d %b %Y').upper())
    pdf.showPage()
    for index, page in enumerate(event.pages, 2):
        if page['theme'] == 'Pastel':
            pdf.setFillColorRGB(.96, .86, .82)
            pdf.rect(0, 0, 560, 660, fill=1, stroke=0)
        pdf.setFillColorRGB(.14, .15, .22)
        if page['theme'] != 'Minimal':
            pdf.drawString(40, 620, 'THE LITTLE MOMENTS')
        cols = 2 if page['size'] > 2 else 1
        width, height = 492 / cols, 544 / min(page['size'], 2)
        for i, key in enumerate(page['ids']):
            photo = Photo.objects.get(pk=key, roll__studio=event)
            pdf.drawImage(ImageReader(BytesIO(photo.content())), 40 + i % cols * width,
                          600 - (i // cols + 1) * height, width - 12, height - 12,
                          preserveAspectRatio=True, anchor='c')
        pdf.drawCentredString(280, 26, f'{index:02}')
        pdf.showPage()
    pdf.save()
    return buf.getvalue()
