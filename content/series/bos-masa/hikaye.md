# Boş Masa — 6 bölümlük mini dizi (kurgu)

**Fikir:** Karadeniz'de küçük bir liman köyü. Kahvehanede otuz yıldır kimsenin oturmadığı bir masa
var. Kahveci Hamdi her sabah o masaya bir çay bırakır. Köydeki herkes masanın kime ait olduğunu
bilir: Hamdi'nin oğlunu öldürdüğü söylenen ve fırtınada kaybolan Kemal Reis'e.

**Anlatıcı:** Nur (29), Hamdi'nin torunu. Babası Ali, o doğmadan birkaç ay önce fırtınada boğuldu.
Anlatım birinci ağızdan; ses ElevenLabs "Derya".

**Dönüş:** Masa bir katilin masası sanılıyor ama aslında bir özrün masası. Her bölüm sırrı bir kat
daha açıyor. Önce katil sanılan adamın yaşadığı, sonra suçsuz olduğu, ardından köyün yalan
söylediği, en sonunda da o yalanın arkasında Nur'un sevdiği dedesinin olduğu ortaya çıkıyor.

## Arka plan (1996)

- Hamdi'nin kahvehanesi borç yüzünden elden gitmek üzeredir. Poyraz gelirken, Kemal'in "çıkmayalım"
  uyarısına rağmen tekneyi denize gönderir. Teknenin adı **NUR**'dur: Ali, doğmamış kızının adını vermiştir.
- O gece dümende Ali vardır. Tekne kayalıkta parçalanır. Rüstem ve iki kişi fenere yüzer. Ali ile
  Kemal kayıptır.
- Fener bekçisi Yakup, kurtardığı adamların ilk sözünü deftere yazar: "Dümende Ali vardı."
- Ertesi sabah kahvehanede ifadeler değişir: "Kemal öldü, ölüye suç yazılsa kimseye zararı olmaz.
  Ali'nin adı temiz kalır, doğacak kızı babasından utanmaz." Fikir Hamdi'nindir.
- Kemal aslında kurtulmuştur. Aylar sonra İzmir'den Hamdi'ye yazar: "Yaşıyorum. Ama dönmeyeceğim."
  Dönerse gerçek ortaya çıkacaktır. Otuz yıl ölü kalmayı seçer, her yıl Hamdi'ye mektup yazar.
- Hamdi o sabahtan beri her gün Kemal'in masasına bir çay koyar. Her sabahki çay bir özürdür.

## Kadro

| id | Ad | Yaş | Rol |
|---|---|---|---|
| nur | Nur | 29 | Anlatıcı, Hamdi'nin torunu |
| hamdi | Hamdi | 78 | Kahveci, Nur'un dedesi |
| bora | Bora | 27 | Kemal Reis'in oğlu; İzmir'de büyüdü |
| kemal | Kemal Reis | 63 | Otuz yıldır ölü sanılan adam |
| rustem | Rüstem Kaptan | 64 | O gece kurtulan üç kişiden biri, kahvehanenin müdavimi |
| yakup | Fenerci Yakup | 86 | Kayalık Feneri'nin bekçisi |
| ali, kemal_genc, hamdi_genc, rustem_genc | — | 1996 | Geriye dönüşler |

## Bölümler

| # | Dosya | Başlık | Açılış (hook) | Puan | Merak kancası |
|---|---|---|---|---|---|
| 1 | `m01.yaml` | Boş Masa | Ben doğmadan babam öldü. Dedem, onu öldüren adamın çayını otuz yıldır her sabah demliyor. Neden? | 62 | "Hamdi biliyor." Dedem şaşırmadı: "Otuz yıl sürdü." |
| 2 | `m02.yaml` | Mektuplar | Bütün hayatım boyunca babamın katilini ölü sandım. Dedem ise her şeyi biliyormuş. Peki ne biliyordu? | 58 | "Torununa doğruyu söyle." Torunu bendim. |
| 3 | `m03.yaml` | Seyir Defteri | Otuz yıllık mektupların sonuncusu benden bahsediyordu. Peki ölü sandığımız adam benden ne istiyor? | 65 | O gece dümende babam vardı. |
| 4 | `m04.yaml` | Yalancı Şahit | Otuz yıl önce üç adam babam için aynı yalanı söyledi. Biri hâlâ her sabah kahvehanemizde. Peki neden? | 50 | "Bu fikir kimindi?" "Deden Hamdi'nin." |
| 5 | `m05.yaml` | Borç | Suçu ölü bir adama yıkan, benim dedemmiş. Peki dedem neden otuz yıl o adama çay koydu? | 60 | Bora'dan mesaj: "Babam iskelede." |
| 6 | `m06.yaml` | İki Çay | Otuz yıl önce ölü sanılan adam, bu sabah köyümüzün iskelesine indi. Peki dedem ne yapacaktı? | 53 | Son: "O sabah dedem, otuz yıldır ilk kez, iki çay demledi." |

Puanlar `.claude/skills/yt-script/hookscore.py` ile alındı. Her bölüm için 4–5 aday yazıldı ve en
yükseği seçildi. Yalnızca, Nur'un yaşıyla çelişen bir aday daha yüksek puan almasına rağmen elendi.
Türkçe kalıplar gerçek izlenme verisiyle doğrulanmadı; puanlar yalnızca kaba bir işarettir.

## Ses ve kurallar (voice.md)

- Birinci ağızdan, gerilimli ve sakin anlatım; kısa cümleler.
- Abartı sıfatı yok. Etkiyi somut ayrıntılar taşıyor: sabahın altısı, poyraz dokuz kuvvetinde,
  02.40, NUR teknesi, İzmir damgalı zarflar.
- Ayrı bir "Bilgi:" sahnesi yok. Açıklamalarda "(Kurgu dizi)" yazıyor.
- Bölümler 82–103 kelime, ~50 sn. Her bölüm "Devamı N. bölümde." ile bitiyor; final hariç.

## Motor eklemeleri (bu dizi için)

- Kahvehane: pencere kenarında boş masa (tek çay + buhar), ocak başında çift katlı çaydanlık,
  askılı tepsi, yere düşen tepsi ve kırık bardak, giriş kapısı, müdavimlerin başını çevirmesi
  (`turn` + `look`), kapalı kahvehane (`closed`), sessizlik (`hush`).
- Ev: otuz yıllık mektup destesi (`letters`) ve el yazısı mektup (`letter`; metni `world.letter`).
- Fener: seyir defteri (`logbook`, `logbook_key`; satırları `world.logbook`).
- Pozlar: `sitdrink`, `sitlook`, `sitsad`, `sittalk`, `carry`, `confess`, `talk`.
- Ses: `shatter`, `pour`, `clink`, `chair`, `rustle` efektleri.
