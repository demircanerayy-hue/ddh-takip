from pathlib import Path

from pptx import Presentation


ROOT = Path(__file__).parent
SOURCE = ROOT / "DDH-Takip-Deger-Odulleri.pptx"
OUTPUT = ROOT / "DDH-Tracking-Values-Awards-EN.pptx"

TRANSLATIONS = {
    "GÜMÜŞTAŞ MADENCİLİK  /  BOLKAR MADENİ":
        "GUMUSTAS MINING  /  BOLKAR MINE",
    "ARAMA BİRİMİ  ·  DEĞER ÖDÜLLERİ BAŞVURUSU":
        "EXPLORATION UNIT  ·  VALUES AWARDS SUBMISSION",
    "Sahadan veriye.\nVeriden güvene.":
        "From the field to data.\nFrom data to trust.",
    "Yeraltı sondaj operasyonları için\nuçtan uca dijital takip":
        "End-to-end digital tracking\nfor underground drilling operations",
    "DDH TAKİP SİSTEMİ": "DDH TRACKING SYSTEM",
    "DDH TAKİP  /  GÜMÜŞTAŞ MADENCİLİK":
        "DDH TRACKING  /  GUMUSTAS MINING",
    "Temsilî saha fotoğrafı · I Love Pixel / Pexels":
        "Illustrative field photo · I Love Pixel / Pexels",
    "SAHADAN BAŞLAYAN DİJİTALLEŞME": "DIGITALIZATION, BUILT AROUND THE FIELD",
    "Operasyonun ritmi,\ntek bir dijital akışta.":
        "The rhythm of operations,\nin one digital workflow.",
    "DDH Takip; kuyu, vardiya, günlük ilerleme ve duraklama bilgisini\n"
    "hakediş değerlendirmesine bağlayan ortak bir çalışma alanı sunar.":
        "DDH Tracking brings together drillhole, shift, daily progress and downtime "
        "information\nin a shared workspace connected to progress payment reviews.",
    "Kaydı birleştir": "Bring records together",
    "Kuyu ve makine bilgisini günlük saha kayıtlarıyla buluştur.":
        "Connect drillhole and rig details with daily field records.",
    "İlerlemeni izle": "Track progress",
    "Vardiya, metraj ve duraklamayı operasyonla ilişkilendir.":
        "Link shifts, drilled metres and downtime to operations.",
    "Sonucu incele": "Review results",
    "Kuyu bazlı hakediş ve geçmiş dönem kayıtlarına ulaşı.":
        "Review drillhole-level progress payments and historical records.",
    "Temsilî saha fotoğrafı · Rajesh Ram / Pexels":
        "Illustrative field photo · Rajesh Ram / Pexels",
    "SAHADA BAŞLAYAN KAYIT": "RECORDING STARTS IN THE FIELD",
    "Her kayıt, daha net bir operasyon görünümü.":
        "Every record brings operations into sharper focus.",
    "Günlük faaliyet bilgisi; kuyu ve vardiya bağlamıyla birlikte değerlendirilir.":
        "Daily activity is reviewed in the context of its drillhole and shift.",
    "KUYU": "DRILLHOLE",
    "Kuyu ve makine\nbilgisi": "Drillhole and rig\ndetails",
    "VARDİYA": "SHIFT",
    "Günlük metraj\nve ilerleme": "Daily metres\ndrilled and progress",
    "DURAKLAMA": "DOWNTIME",
    "Neden ve süre\nkayıtları": "Cause and duration\nrecords",
    "TAKİP": "TRACKING",
    "Filtreleme,\nraporlama, dışa aktarım":
        "Filtering,\nreporting and export",
    "WHATSAPP'TAN METRAJ AKTARIMI": "METREAGE IMPORT FROM WHATSAPP",
    "Mesajlardan önerilen kuyu tabanı artışı ve vardiya; kayda eklenmeden önce kullanıcı onayına sunulur.":
        "The suggested change in drillhole depth and shift are extracted from messages "
        "and shown for user approval before being recorded.",
    "OPERASYONDAN FİNANSAL GÖRÜNÜRLÜĞE":
        "FROM OPERATIONS TO FINANCIAL VISIBILITY",
    "Hakediş hesaplanabilir,\ngeriye dönük izlenebilir.":
        "Progress payments can be calculated\nand reviewed over time.",
    "Kuyu bazındaki operasyon verisi, ilgili finansal kalemlerle\n"
    "aynı değerlendirme akışında ele alınır.":
        "Drillhole-level operational data and related financial items\n"
        "are considered in the same review workflow.",
    "Metraj ve bekleme": "Drilled metres and standby",
    "Delgi, bekleme ve kuyu içi ölçüm kalemleri.":
        "Drilling, standby and in-hole survey items.",
    "Kesinti ve finans özeti": "Deductions and financial summary",
    "Kuyu bazlı veya seçili kuyular için ortak kesinti girişi.":
        "Enter deductions by drillhole or as a shared amount for selected drillholes.",
    "Arşiv ve dışa aktarım": "Archive and export",
    "Aylık snapshot, finansal detaylar ve rapor çıktıları.":
        "Monthly snapshots, financial details and report exports.",
    "Temsilî yeraltı makinesi fotoğrafı · Max Mishin / Pexels":
        "Illustrative underground machine photo · Max Mishin / Pexels",
    "GÜVENILIR IŞ AKIŞI": "A TRUSTWORTHY WORKFLOW",
    "Güven, kontrol edilebilir adımlarla kurulur.":
        "Trust is built through steps that can be verified.",
    "Otomasyon hız kazandırırken, önemli geçişlerde karar ve kayıt açık kalır.":
        "Automation adds speed while decisions and records remain visible at key steps.",
    "Önce kullanıcı onayı": "User approval comes first",
    "WhatsApp mesajından çıkarılan metraj, doğrudan kaydedilmez; kullanıcı onaylar.":
        "Metreage extracted from WhatsApp messages is not saved automatically; "
        "the user reviews and approves it.",
    "Geçmiş kayıt korunur": "Historical records are preserved",
    "Arşivlenen hakediş, sonradan değişmeyen bir dönem snapshot'ı olarak saklanır.":
        "Archived progress payments are stored as period snapshots that are not "
        "changed later.",
    "Başarısızlık görünürd?r": "Failures are visible",
    "Başarısızlık görünürdür": "Failures are visible",
    "Bildirim gönderilemezse hakediş kontrol bekliyor durumuna geçirilmez.":
        "If a notification cannot be sent, the progress payment is not moved to "
        "the awaiting-review status.",
    "İŞ AKIŞI TASARIMI  ·  ONAY  ·  İZLENEBİLİRLİK  ·  "
    "HATA DURUMUNDA AÇIK GERİ BİLDİRİM":
        "WORKFLOW DESIGN  ·  APPROVAL  ·  TRACEABILITY  ·  "
        "CLEAR FEEDBACK WHEN SOMETHING GOES WRONG",
    "ÖLÇÜLEBİLİR VERİ TABANI": "A MEASURABLE DATA FOUNDATION",
    "Ön yüklenmiş kuyu kaydı": "preloaded drillhole records",
    "Bu sayı, uygulamanın ön yüklü veri kümesindeki kayıt hacmidir.\n"
    "Operasyonel tasarruf veya performans artışı iddiası değildir.":
        "This is the number of records in the application's preloaded dataset.\n"
        "It is not a claim of operational savings or improved performance.",
    "Sahadaki emeği görünür,\noperasyon bilgisini izlenebilir,\n"
    "kararı daha kontrollü kılan\ndijital bir çalışma zemini.":
        "A digital workspace that makes field work visible,\n"
        "operational information traceable,\n"
        "and decisions more controlled,\n"
        "at every step.",
    "Gümüştaş Madencilik · Bolkar Madeni · Arama Birimi":
        "Gumustas Mining · Bolkar Mine · Exploration Unit",
    "Veri kapsamı: uygulamadaki ön yüklü kuyu kayıtları · Temsilî saha fotoğrafı · "
    "I Love Pixel / Pexels":
        "Dataset: preloaded drillhole records in the app · Illustrative field photo · "
        "I Love Pixel / Pexels",
}


def main():
    if not SOURCE.is_file():
        raise FileNotFoundError(f"Presentation not found: {SOURCE}")

    presentation = Presentation(str(SOURCE))
    missing = []

    for slide in presentation.slides:
        for shape in slide.shapes:
            if not shape.has_text_frame or not shape.text.strip():
                continue
            original = shape.text
            translated = TRANSLATIONS.get(original)
            if translated is None:
                if original not in {"01", "02", "03", "04", "05", "06",
                                    "1.359", "01  /  06", "02  /  06",
                                    "03  /  06", "04  /  06", "05  /  06",
                                    "06  /  06"}:
                    missing.append(original)
                continue

            old_lines = original.split("\n")
            new_lines = translated.split("\n")
            if len(old_lines) != len(new_lines):
                raise ValueError(f"Line count changed for: {original!r}")

            for paragraph, new_text in zip(shape.text_frame.paragraphs, new_lines):
                if paragraph.runs:
                    paragraph.runs[0].text = new_text
                    for run in paragraph.runs[1:]:
                        run.text = ""
                else:
                    paragraph.text = new_text

    if missing:
        raise ValueError("Untranslated text found:\n" + "\n".join(missing))

    presentation.core_properties.title = "DDH Tracking | Values Awards"
    presentation.core_properties.subject = (
        "Gumustas Mining, Bolkar Mine, Exploration Unit"
    )
    presentation.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    main()
