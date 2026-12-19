KISISEL DIJITAL GAZETE - TEKNIK SARTNAME VE KURULUM REHBERI
====================================================================

1. PROJE OZETI VE MIMARI KARARLAR
--------------------------------------------------------------------
- Amac: Belirlenen RSS kaynaklarindan ve YouTube kanallarindan guncel 
  icerikleri ceken bir Python veri motoru ve bu veriyi klasik New York 
  Times estetiginde (goz yormayan karanlik mod) sunan statik bir web 
  arayuzu olusturmak.
- Mimari Yaklasim (Data-Driven / GitOps): Backend veya veritabani 
  kullanilmaz. Kaynaklar ve oncelikler lokaldeki sources.json 
  dosyasindan yonetilir.
- Gelistirme Asamalari:
  * Mevcut Asama (Localhost & Veri Motoru): Python cekici + statik 
    arayuzun lokalde tasarlanip dogrulanmasi.
  * Sonraki Asama (GitHub Actions + Pages): Her sabah otomatik calisma, 
    sources.json degistiginde aninda tetiklenme (paths: ['sources.json']) 
    ve main dalina "bot: GG.AA.YY" mesajiyla commit/deploy. 
    (Not: Bot main dalina gunluk push atacagi icin, lokalde sources.json 
    duzenlemeden once git pull alinmasi gerekir.)


2. KLASOR YAPISI
--------------------------------------------------------------------
daily-gazette/
|-- .github/
|   `-- workflows/
|       `-- daily-news.yml    (Sonraki asamada eklenecek)
|-- data/
|   `-- latest.json           (Scriptin urettigi tek guncel veri dosyasi)
|-- scripts/
|   `-- fetch_news.py         (RSS & YouTube cekici + normalizasyon)
|-- index.html                (3 sutunlu NYT karanlik gazete arayuzu)
|-- style.css                 (Goz yormayan komur/kirik beyaz tema)
|-- app.js                    (JSON fetch, sekme gecisi, localStorage)
|-- sources.json              (Kaynaklar, kategoriler ve oncelik tanimlari)
`-- requirements.txt          (feedparser, python-dateutil)


3. KONFIGURASYON (sources.json)
--------------------------------------------------------------------
Asagidaki 6 haber kategorisini ve YouTube kanallarini iceren bir 
sources.json dosyasi olusturulmalidir (ilk test icin her kategoriye 
2-3 gercek ve calisan RSS linki, YouTube icin 3-4 ornek channel_id 
eklenecek):

- mobile_gaming : Mobil Oyun
- pc_gaming     : PC Oyunu
- ai            : Yapay Zeka
- tech          : Teknoloji (Donanim & Yazilim agirlikli)
- world         : Dunya Gundemi
- turkey        : Turkiye Gundemi
- youtube       : YouTube Kanallari (name, channel_id)

Alan Semasi:
- Haber kaynaklari  : name, url, priority (1 = en yuksek oncelik, 2 = normal)
- YouTube kaynaklari: name, channel_id


4. VERI CEKME MOTORU (scripts/fetch_news.py)
--------------------------------------------------------------------
- Bagimliliklar: feedparser, python-dateutil.
- Hata Izolasyonu: Her kaynak bagimsiz try/except blogunda ve 10 saniye 
  timeout ile cekilmelidir. Bozuk veya yanit vermeyen tek bir RSS tum 
  scripti durdurmamalidir.
- Haber Filtreleme ve Siralama:
  * Son 24-48 saat icindeki haberler onceliklendirilir (bir kategoride 
    son 24 saatte yeterli haber yoksa kaynak basina en guncel 5 haber 
    alinir).
  * Ayni URL'ye sahip tekrar eden haberler temizlenir.
  * Tum tarihler Turkiye saatine (UTC+3) normalize edilir.
  * Oncelik Mantigi: priority: 1 olan kaynaklarin son 24 saat icindeki 
    en guncel 1 haberi o kategorinin featured (one cikan) haberi olarak 
    isaretlenir. Alt akista bayat haber tuzagini onlemek icin oncelik 
    sadece son 24 saat icindeki haberlerde agirlik olarak kullanilir, 
    geri kalani kronolojik siralanir.
- YouTube Cekimi (API'siz, Sifir Kota):
  * Resmi RSS adresi kullanilir: 
    https://www.youtube.com/feeds/videos.xml?channel_id={id}
  * Baslik, link, yayin tarihi, kanal adi ve thumbnail URL'si cekilip 
    en yeniden eskiye siralanir.
- Cikti: Tum veriler generated_at zaman damgasiyla birlikte 
  data/latest.json dosyasina yazilir.


5. STATIK ARAYUZ (index.html, style.css, app.js)
--------------------------------------------------------------------
- Teknoloji: Saf, sifir bagimlilikli HTML/CSS/JS (React veya harici JS 
  framework kullanilmayacak).
- Estetik ve Renk Paleti (Goz Yormayan NYT Karanlik Mod):
  * Arka plan       : Koyu komur (#121212 / #161616) - saf siyah yok.
  * Ana metin       : Kirik gazete beyazi (#E5E5E0) - saf beyaz yok.
  * Ikincil metin   : #9A9A95
  * Ayirici cizgiler: 1px solid #2A2A2A
  * Tipografi       : Basliklarda serif font (Newsreader veya Playfair 
                      Display), govde ve meta bilgilerde okunakli 
                      sans-serif (Inter veya sistem fontu).
- Ust Bilgi (Masthead): Gazete basligi, bugunun tarihi ve latest.json 
  icindeki son guncelleme saati.
- 3 Sutunlu Masaustu Yerlesimi:
  1. Sol Sutun (~22%): Sirasiyla 6 kategori butonu (Mobil Oyun, PC 
     Oyunu, Yapay Zeka, Teknoloji, Dunya Gundemi, Turkiye Gundemi). Her 
     butonun altinda o kategorinin priority: 1 kaynaginin one cikan 
     haber basligi yer alir. Dikey tasmayi onlemek icin bu metin CSS 
     ile maksimum 2 satirla (-webkit-line-clamp: 2) sinirlandirilir.
  2. Orta Sutun (~53%): Sayfa acildiginda varsayilan olarak PC Oyunu 
     sekmesi aktif gelir. Ustte o kategorinin manseti, altinda ince 
     cizgilerle ayrilmis 2 sutunlu gazete haber akisi (Baslik + Kaynak 
     + Saat).
  3. Sag Sutun (~25%): "Gunun Videolari" basligi altinda YouTube 
     kanallarindan gelen en guncel videolar (kucuk kapak gorseli + 
     baslik + kanal adi + saat). Kapak gorselleri varsayilan olarak 
     filter: grayscale(100%) olur, uzerine gelince (hover) renklenir.
- Okundu Takibi (Sunucusuz): Tiklanan haber ve video linkleri 
  tarayicinin localStorage'ina kaydedilir ve arayuzde soluklastirilir.


6. LOKAL TEST KOMUTLARI
--------------------------------------------------------------------
1. Bagimliliklari kur:
   pip install -r requirements.txt

2. Veriyi cek ve data/latest.json dosyasini uret:
   python scripts/fetch_news.py

3. Localhost sunucusunu baslat (fetch API icin gerekli):
   python -m http.server 8000

Tarayicidan http://localhost:8000 adresini acarak arayuzu ve veri 
akisini dogrulayabilirsin.