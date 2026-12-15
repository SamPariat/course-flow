# Copyright Semester Garden contributors
"""QR codes as inline SVG, generated with segno."""

import io

import segno


class SegnoQrRenderer:
    """Implements ``IQrRenderer``."""

    def svg(self, payload: str) -> str:
        """Render the payload.

        Args:
            payload: Text to encode.

        Returns:
            Inline SVG markup, with its namespace and a title for screen readers.
        """
        code = segno.make(payload, error="m")
        buffer = io.BytesIO()
        # ``svg_inline`` always drops the namespace. Without ``xmlns`` a browser will not draw the
        # SVG when it is used as an image (for example in a data URL), so save it ourselves.
        code.save(
            buffer,
            kind="svg",
            xmldecl=False,
            svgns=True,
            nl=False,
            scale=4,
            border=2,
            title="UPI payment QR code",
        )
        return buffer.getvalue().decode("utf-8")
