# Portalus Island

Use the [Dynamic Island compact/expanded model](https://developer.apple.com/design/human-interface-guidelines/live-activities), not its artwork. The compact island shows time plus one relevant signal: an active timer on Windows or playing media on Android. Expand to reveal actions in place.

Opaque surfaces, neutral grays, one optional user accent, system UI type, tabular clock digits, no gradients or glow. Primary actions use 20–24 px/dp icons with a plain label and a 44 px (Windows) or 48 dp (Android) target. Keep a visible way to collapse. Use a short entrance transition; Android follows the system animator scale and Windows follows both the application and operating-system motion settings.

Android display margins account for bars and cutouts. Voice shortcuts never start the Android microphone from the overlay; they open the assistant. Android media uses the existing notification access grant; Windows has audio settings, not player controls. iOS has no global overlay.
