from io import BytesIO
from decimal import Decimal

from django.conf import settings
from django.core.mail import EmailMessage
from django.http import HttpResponse


def _money(value):
    try:
        return f"Rs. {Decimal(value):,.2f}"
    except Exception:
        return f"Rs. {value}"


def _payment_details():
    return {
        "payee": getattr(settings, "INVOICE_PAYEE_NAME", "ProcureIQ Pvt. Ltd."),
        "esewa": getattr(settings, "INVOICE_ESEWA_ID", "98XXXXXXXX"),
        "bank_name": getattr(settings, "INVOICE_BANK_NAME", "Nepal Bank Ltd."),
        "bank_account_name": getattr(settings, "INVOICE_BANK_ACCOUNT_NAME", "ProcureIQ Pvt. Ltd."),
        "bank_account_no": getattr(settings, "INVOICE_BANK_ACCOUNT_NO", "01234567890"),
        "qr_text": getattr(settings, "INVOICE_QR_TEXT", ""),
    }


def _qr_payload(bill, details, balance_due):
    if details["qr_text"]:
        return details["qr_text"]
    parts = [details["payee"]]
    if details["esewa"]:
        parts.append(f"eSewa {details['esewa']}")
    parts.append(f"BILL-{bill.id:04d}")
    parts.append(f"Due Rs. {Decimal(balance_due):,.2f}")
    return " | ".join(parts)


def _build_invoice_pdf_reportlab(bill):
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"Invoice BILL-{bill.id:04d}",
    )

    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="Brand", fontSize=20, leading=24, textColor=colors.HexColor("#17231D"), fontName="Helvetica-Bold", spaceAfter=2))
    styles.add(ParagraphStyle(name="Muted", fontSize=9, leading=12, textColor=colors.HexColor("#6B7C74"), spaceAfter=0))
    styles.add(ParagraphStyle(name="Section", fontSize=10, leading=12, textColor=colors.HexColor("#41524B"), fontName="Helvetica-Bold", spaceBefore=8, spaceAfter=6))
    styles.add(ParagraphStyle(name="NormalSmall", fontSize=9, leading=12, textColor=colors.HexColor("#17231D")))
    styles.add(ParagraphStyle(name="RightSmall", fontSize=9, leading=12, textColor=colors.HexColor("#17231D"), alignment=2))

    story = []
    bill_no = f"BILL-{bill.id:04d}"
    customer = bill.customer_name or "Walk-in Customer"
    created = bill.created_at.strftime("%Y-%m-%d %H:%M") if bill.created_at else ""

    header = Table(
        [[
            [Paragraph("ProcureIQ", styles["Brand"]), Paragraph("SALES INVOICE", styles["Muted"])],
            [Paragraph(f"<b>Invoice No:</b> {bill_no}", styles["NormalSmall"]),
             Paragraph(f"<b>Date:</b> {created}", styles["NormalSmall"]),
             Paragraph(f"<b>Status:</b> {bill.status}", styles["NormalSmall"])],
        ]],
        colWidths=[100 * mm, 70 * mm],
    )
    header.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ALIGN", (1, 0), (1, 0), "RIGHT"),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
        ("LINEBELOW", (0, 0), (-1, -1), 1, colors.HexColor("#1F2D26")),
    ]))
    story.append(header)
    story.append(Spacer(1, 5 * mm))

    story.append(Paragraph(f"<b>Bill To:</b> {customer}", styles["NormalSmall"]))
    if bill.customer_email:
        story.append(Paragraph(f"<b>Email:</b> {bill.customer_email}", styles["NormalSmall"]))
    story.append(Spacer(1, 4 * mm))

    data = [["#", "Item", "Brand", "Qty", "Unit Price", "Amount"]]
    for idx, it in enumerate(bill.items.select_related("item__brand").all(), start=1):
        brand = it.item.brand.name if it.item and it.item.brand else "—"
        data.append([str(idx), it.item.name if it.item else "-", brand, str(it.quantity), _money(it.unit_price), _money(it.subtotal)])
    if len(data) == 1:
        data.append(["-", "No items", "-", "-", "-", _money(0)])

    items_table = Table(data, colWidths=[10 * mm, 55 * mm, 30 * mm, 18 * mm, 28 * mm, 29 * mm], repeatRows=1)
    items_table.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#41524B")),
        ("LINEBELOW", (0, 0), (-1, 0), 1, colors.HexColor("#1F2D26")),
        ("LINEBELOW", (0, 1), (-1, -1), 0.5, colors.HexColor("#E6ECE9")),
        ("ALIGN", (3, 1), (-1, -1), "RIGHT"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FAFCFB")]),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(items_table)

    total = bill.total_amount
    paid = sum((p.amount for p in bill.payments.all()), Decimal("0"))
    balance = total - paid
    overpaid = abs(balance) if balance < 0 else Decimal("0")
    balance_due = Decimal("0") if balance < 0 else balance

    totals_data = [["Subtotal", _money(total)], ["Paid", _money(paid)], ["Balance Due", _money(balance_due)]]
    if overpaid > 0:
        totals_data.append(["Overpaid", _money(overpaid)])
    totals = Table(totals_data, colWidths=[35 * mm, 35 * mm])
    totals_style = [
        ("ALIGN", (0, 0), (-1, -1), "RIGHT"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("LINEABOVE", (0, -1), (-1, -1), 1, colors.HexColor("#1F2D26")),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]
    totals.setStyle(TableStyle(totals_style))
    story.append(Spacer(1, 4 * mm))
    story.append(Table([[Spacer(1, 0), totals]], colWidths=[100 * mm, 70 * mm], style=TableStyle([("ALIGN", (1,0), (1,0), "RIGHT")])))

    # Simple payment block (only when there is a balance due)
    if balance_due > 0:
        details = _payment_details()
        story.append(Spacer(1, 8 * mm))
        try:
            from reportlab.graphics.barcode import qr
            from reportlab.graphics.shapes import Drawing

            qr_widget = qr.QrCodeWidget(_qr_payload(bill, details, balance_due))
            bounds = qr_widget.getBounds()
            w = bounds[2] - bounds[0]
            h = bounds[3] - bounds[1]
            d = Drawing(22 * mm, 22 * mm, transform=[22 * mm / w, 0, 0, 22 * mm / h, 0, 0])
            d.add(qr_widget)
        except Exception:
            d = Paragraph("<b>Scan to pay</b>", styles["NormalSmall"])

        bank_line = f"Bank: {details['bank_name']}, A/C {details['bank_account_no']} ({details['bank_account_name']})"
        esewa_line = f"eSewa / Khalti: {details['esewa']}" if details['esewa'] else None
        info_parts = [p for p in [esewa_line, bank_line] if p]
        pay_lines = Table([
            [Paragraph("<b>Pay by QR / Bank Transfer</b>", styles["NormalSmall"])],
            [Paragraph("&nbsp;&nbsp;|&nbsp;&nbsp;".join(_esc(p) for p in info_parts), styles["NormalSmall"])],
            [Paragraph('<font color="#6B7C74" size="8">Scan to pay the balance due, then share the reference with the cashier for confirmation.</font>', styles["Muted"])],
        ], colWidths=[140 * mm])
        pay_lines.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 1),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        pay_block = Table([[d, pay_lines]], colWidths=[28 * mm, 142 * mm])
        pay_block.setStyle(TableStyle([
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LINEABOVE", (0, 0), (-1, 0), 0.5, colors.HexColor("#DCE6E1")),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ("LEFTPADDING", (0, 0), (0, 0), 0),
            ("LEFTPADDING", (1, 0), (1, 0), 6),
        ]))
        story.append(pay_block)

    story.append(Spacer(1, 10 * mm))
    story.append(Table(
        [[Paragraph("Thank you for your business.", styles["Muted"])]],
        colWidths=[170 * mm],
        style=TableStyle([("LINEABOVE", (0,0), (-1,-1), 0.5, colors.HexColor("#E6ECE9")), ("TOPPADDING", (0,0), (-1,-1), 8)]),
    ))
    doc.build(story)
    buffer.seek(0)
    return buffer


def make_qr_svg(bill, balance_due):
    """Return an SVG QR code for the balance due (used by the invoice preview)."""
    from reportlab.graphics.barcode import qr
    from reportlab.graphics.shapes import Drawing
    from reportlab.graphics import renderSVG

    details = _payment_details()
    qr_widget = qr.QrCodeWidget(_qr_payload(bill, details, balance_due))
    bounds = qr_widget.getBounds()
    w = bounds[2] - bounds[0]
    h = bounds[3] - bounds[1]
    d = Drawing(100, 100, transform=[100 / w, 0, 0, 100 / h, 0, 0])
    d.add(qr_widget)
    return renderSVG.drawToString(d)


def _esc(text):
    return (str(text) if text is not None else "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _build_invoice_pdf_basic(bill):
    # Fallback PDF generator (no external deps) so the feature works even if reportlab isn't installed.
    lines = []
    bill_no = f"BILL-{bill.id:04d}"
    lines.append("ProcureIQ - SALES INVOICE")
    lines.append(f"Invoice No: {bill_no}")
    lines.append(f"Date: {bill.created_at.strftime('%Y-%m-%d %H:%M') if bill.created_at else ''}")
    lines.append(f"Status: {bill.status}")
    lines.append(f"Bill To: {bill.customer_name or 'Walk-in Customer'}")
    if bill.customer_email:
        lines.append(f"Email: {bill.customer_email}")
    lines.append("")
    lines.append("Items:")
    for idx, it in enumerate(bill.items.select_related('item__brand').all(), start=1):
        brand = it.item.brand.name if it.item and it.item.brand else "-"
        lines.append(f"{idx}. {it.item.name} ({brand})  Qty:{it.quantity}  Unit:{_money(it.unit_price)}  Amount:{_money(it.subtotal)}")
    if bill.items.count() == 0:
        lines.append("- No items")
    total = bill.total_amount
    paid = sum((p.amount for p in bill.payments.all()), Decimal("0"))
    balance = total - paid
    lines.append("")
    lines.append(f"Subtotal: {_money(total)}")
    lines.append(f"Paid: {_money(paid)}")
    lines.append(f"Balance Due: {_money(max(balance, Decimal('0')))}")
    if balance < 0:
        lines.append(f"Overpaid: {_money(abs(balance))}")

    # Very small single-page PDF
    y = 800
    content = ["BT", "/F1 11 Tf"]
    for line in lines[:60]:
        safe = _esc(line).replace("(", r"\(").replace(")", r"\)")
        content.append(f"1 0 0 1 50 {y} Tm ({safe}) Tj")
        y -= 16
    content.append("ET")
    stream = "\n".join(content).encode("latin-1", errors="replace")

    objects = []
    def add(obj): objects.append(obj); return len(objects)
    font_id = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    contents_id = add(f"<< /Length {len(stream)} >>\nstream\n".encode("latin-1") + stream + b"\nendstream")
    page_id = add(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {contents_id} 0 R >>")
    # Fix page to reference pages object id 2; we'll insert pages/catalog in right order
    objects[page_id-1] = f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 {font_id} 0 R >> >> /Contents {contents_id} 0 R >>"
    # Rebuild with proper IDs: 1 catalog, 2 pages, 3 font, 4 contents, 5 page
    objects = []
    add("<< /Type /Catalog /Pages 2 0 R >>")  # 1
    add("<< /Type /Pages /Kids [5 0 R] /Count 1 >>")  # 2
    add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")  # 3
    add(f"<< /Length {len(stream)} >>\nstream\n".encode("latin-1") + stream + b"\nendstream")  # 4
    add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>")  # 5

    out = BytesIO()
    out.write(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    xref = [0]
    for i, obj in enumerate(objects, start=1):
        xref.append(out.tell())
        out.write(f"{i} 0 obj\n".encode("latin-1"))
        if isinstance(obj, bytes):
            out.write(obj)
        else:
            out.write(obj.encode("latin-1"))
        out.write(b"\nendobj\n")
    xref_pos = out.tell()
    out.write(f"xref\n0 {len(objects)+1}\n".encode("latin-1"))
    out.write(b"0000000000 65535 f \n")
    for pos in xref[1:]:
        out.write(f"{pos:010d} 00000 n \n".encode("latin-1"))
    out.write(f"trailer\n<< /Size {len(objects)+1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF".encode("latin-1"))
    out.seek(0)
    return out


def build_invoice_pdf(bill):
    try:
        return _build_invoice_pdf_reportlab(bill)
    except Exception:
        # Fallback so PDF/email still works without reportlab installed.
        return _build_invoice_pdf_basic(bill)


def make_invoice_response(bill, as_attachment=True):
    pdf = build_invoice_pdf(bill)
    filename = f"BILL-{bill.id:04d}-invoice.pdf"
    response = HttpResponse(pdf.getvalue(), content_type="application/pdf")
    disposition = "attachment" if as_attachment else "inline"
    response["Content-Disposition"] = f'{disposition}; filename="{filename}"'
    return response


def email_invoice(bill, to_email=None, subject=None, message=None):
    recipient = to_email or bill.customer_email
    if not recipient:
        raise ValueError("No recipient email provided.")

    bill_no = f"BILL-{bill.id:04d}"
    subject = subject or f"Invoice {bill_no} from ProcureIQ"
    message = message or (
        f"Hello {bill.customer_name or 'Customer'},\n\n"
        f"Please find attached your invoice {bill_no}.\n"
        f"Total: {_money(bill.total_amount)}\n"
        f"Status: {bill.status}\n\n"
        f"Thank you,\nProcureIQ"
    )

    pdf = build_invoice_pdf(bill)
    email = EmailMessage(
        subject=subject,
        body=message,
        from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
        to=[recipient],
    )
    email.attach(f"{bill_no}-invoice.pdf", pdf.getvalue(), "application/pdf")
    email.send(fail_silently=False)
    return recipient


