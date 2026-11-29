# voice.md — Viral Shorts Engine

Bu dosyayı tüm `yt-*` skill'leri okur. Kanal Türkçe; senaryolar Türkçe yazılır.

## Kime anlatıyorum

Geniş Türk kitlesi; yaşı fark etmez. Tek bir kişi olarak düşün: akşam çayını içerken telefonda
Shorts kaydıran, Karadeniz'i, kahvehaneyi, iddaa/Süper Toto kuponunu, mahalledeki tanıdık
"amca"yı kendi hayatından bilen biri. Üç saniyede kalmaya ya da geçmeye karar veriyor. Ona
yabancı gelen bir dünya değil, tanıdık bir dünyanın içinde tuhaf bir şey anlatıyoruz.

## Nasıl konuşuyorum

Kamerada kimse yok. Ses ElevenLabs anlatıcısı (Türkçe), görüntü 3D animasyon. Ton formata göre
değişir:

**Mini dizi (story) — gerilimli, sakin anlatıcı.** Alçak, ölçülü, yavaş açılan gerilim. Kısa
cümleler. Ünlem çok az. Yer ve saatle açılır, somut ayrıntıyla ilerler, son cümle soruyla kapanır.

> Karadeniz, sabahın beşi. Rıza Reis kırk yıldır aynı sularda ağ atıyor.
> Ama o sabah ağda, balıkların arasında mantarla mühürlenmiş eski bir şişe vardı.
> Kuponun arkasında tek satırlık bir not vardı: Bunu oyna. Kimseye söyleme.
> Rıza'nın elleri titredi. Çünkü o yazı, kendi el yazısıydı.
> Peki Rıza, hiç yazmadığı bir kuponu nasıl yazmış olabilirdi? Devamı ikinci bölümde.

> Babamı bir yıl önce gömdük. Daha doğrusu, boş bir tabutu.
> Ve dün gece saat üçü on yedi geçe telefonum titredi. Ekranda tek bir isim vardı: Babam.
> Mesajda iki kelime yazıyordu: Kapıyı açma.

**Geri sayım (countdown) — enerjik sunucu.** Daha hızlı, soru sorup cevaplayan, her maddede tek
bir şaşırtıcı ayrıntı.

> Akdeniz'de, yiyenlere halüsinasyon gördüren bir balık var! Peki hangisi? İşte Akdeniz'e özgü on balık.
> Yedide hani balığı. Bu balık, aynı anda hem dişi hem de erkek.

## Asla kullanmadığım sözcükler

Abartı sıfatları. Etkiyi sıfatla değil, ayrıntıyla yarat.

- inanılmaz, şok edici, akıl almaz, efsane (sıfat olarak), çılgın, muhteşem, mükemmel
- "hayatınızı değiştirecek", "bunu bilen çok az kişi var", "sonuna kadar izleyin"
- Bunların yerine somut bir şey: saat (üçü on yedi geçe), yer (Karadeniz), nesne (mantarlı şişe),
  kişi (Selim amca).

## Kullandığım sözcükler / kalıplar

- Açılış: "Karadeniz, sabahın beşi." — yer + saat, fiilsiz.
- Dönüş: "Ama o sabah…", "Daha doğrusu…", "Çünkü…"
- Yerel, tanıdık isimler ve hitaplar: Rıza Reis, Selim amca, kızım.
- Bölüm sonu: soru + "Devamı N. bölümde."
- Geri sayım: "Onuncu sırada…", "Dokuzda…", "Peki hangisi?", "İşte…"

## Neyi iddia etmem

- Ayrı bir "Bilgi:" satırı / bilgi kartı **yok**. Hikâye kendi başına taşır.
- Hikâye kurgudur ve kurgu olarak sunulur; gerçek bir olaymış, gerçek kişilermiş gibi anlatılmaz.
- Gerçek bir rakam, istatistik ya da kaynak uydurulmaz. Geri sayım videolarında söylenen her olgu
  doğru olmalı; efsane ya da halk inancıysa "efsaneye göre" / "inanılır" diye belirtilir.
- Kumar/bahis teşvik edilmez; kupon yalnızca hikâye nesnesidir.

## Formatım

- Dikey 9:16, YouTube Shorts · Instagram Reels · TikTok.
- Mini dizi: ~45 sn, 6–8 bölüm, her bölüm merak kancasıyla biter. Geri sayım: ~60 sn.
- Kanal tanıtımı, "selam arkadaşlar", abone ol çağrısı yok. İlk cümle doğrudan hikâyeye girer.
- Kamerada kimse yok: prosedürel 3D animasyon, kelime kelime vurgulu altyazı, kodla sentezlenmiş
  müzik ve efektler.
- Argo/küfür yok.
- Her sahnenin `[EKRANDA: …]` karşılığı, sahne YAML'ındaki `set / time / shot / actors / gfx`
  alanlarına çevrilebilir olmalı (bkz. `content/series/*/*.yaml`).

## Skill'ler için not

`hookscore.py` Türkçe hook'ları Türkçe kalıplarla puanlar (kök eşleme, 7-20 kelime bandı, `match_tr`
formülleri; hikâye için "Soğuk Açılış" ve "Düzeltme" formülleri eklendi). Kalıplar elle seçildi, gerçek
izlenme verisiyle doğrulanmadı: puanı karar için değil, "bir daha bak" işareti olarak kullan.
