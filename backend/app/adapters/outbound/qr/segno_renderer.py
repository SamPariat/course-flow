# Copyright Semester Garden contributors
"""QR codes as inline SVG, generated with segno."""

import segno


class SegnoQrRenderer:
    """Implements ``IQrRenderer``."""

    def svg(self, payload: str) -> str:
        """Render the payload.

        Args:
            payload: Text to encode.

        Returns:
            Inline SVG markup with a title for screen readers.
        """
        code = segno.make(payload, error="m")
        return code.svg_inline(scale=4, border=2, title="UPI payment QR code")
