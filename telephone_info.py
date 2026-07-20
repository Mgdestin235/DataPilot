"""Affiche l'adresse à ouvrir sur le téléphone + QR code à scanner."""

import socket


def ip_locale() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


if __name__ == "__main__":
    url = f"http://{ip_locale()}:8501"
    print("=" * 52)
    print("  DataPilot — Accès depuis votre téléphone Android")
    print("=" * 52)
    print()
    print(f"  1. Connectez le téléphone au MÊME Wi-Fi que ce PC")
    print(f"  2. Ouvrez Chrome et allez sur :  {url}")
    print(f"     (ou scannez le QR code ci-dessous)")
    print(f"  3. Menu Chrome (⋮) → « Ajouter à l'écran d'accueil »")
    print(f"     → DataPilot s'installe comme une application")
    print()
    try:
        import qrcode

        qr = qrcode.QRCode(border=1)
        qr.add_data(url)
        qr.print_ascii(invert=True)
    except Exception:
        pass
    print()
