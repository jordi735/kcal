# KCAL landing page media

The [landing page](../src/screens/Landing.tsx) and [example conversations](../src/components/ChatExamples.tsx)
use fictional meals and weigh-ins. They illustrate calculations from saved
foods, weighed portions and account data. The examples never read an account,
run searches or write to the food log.

For a local preview, follow the [README](../README.md#preview-the-landing-page).
To check the page after changing media, run
`npx playwright test tests/e2e/landing.spec.ts`. Check the image crop on
mobile and desktop, the text and numbers in each conversation and the
poster for every clip with reduced motion enabled.

## Interactive demo

**Try demo** first asks for a theme if the browser has no valid saved choice.
Press **Continue** to save the theme and enter the demo, or **Exit demo**
to return without saving. The signed-in tracker uses the same choice. Each
visit starts with a [fresh sample log](../src/demo/seed.ts) dated relative to
the device's local day. Today's four foods match the **Log food** recording,
with the oats and latte grouped as **Breakfast** (490 kcal).
The sample also includes the previous three days, saved foods, daily targets
and eight weekly weigh-ins. To reproduce the selection and grouping clips,
ungroup Breakfast first. That keeps both entries and the day's totals intact.

The [demo data hook](../src/demo/useDemoData.ts) keeps sample data in memory.
The food picker and weight editor use [tracker services](../src/trackerServices.ts)
bound to that visit. Global search and scanning require sign-in. Choosing
a new theme in Settings saves it immediately. The high-quality protein
toggle stays local to the demo. **Exit** returns to the launcher.
**Create account** resumes the email or code field. Both discard the demo,
as does a sign-in in another tab. No demo data carries over to the account.

Run `npx playwright test tests/e2e/demo.spec.ts tests/e2e/demo-isolation.spec.ts`
to check the interactive flows and isolation from accounts.

## App recordings

All three clips show the KCAL tracker in Chromium with the Carbon theme and
fictional data. Use a 360 × 720 viewport at 2× scale and wait for both fonts.
Export each silent clip as a 720 × 1440 H.264 MP4 at 30 fps with fast start.
The WebP posters show the key state even when reduced motion prevents autoplay.
Keep the captions and accessible descriptions in [TrackerDemo](../src/components/TrackerDemo.tsx)
in sync with the recordings.

The player mounts one clip at a time with `preload="none"` and attaches
its poster when the clip first enters view. Autoplay waits for scrolling
to settle with at least half the video visible. A jump past the demo should
leave it on the poster. A manual pause applies across clips, and reduced
motion disables autoplay. **Watch app demo** starts the selected clip from
the beginning. Scrolling away or hiding the tab pauses playback, including
the illustrated setup demos.

- [Log food](../src/assets/log-food.mp4) starts on the [day view](../src/assets/log-food.webp).
  Open Add Food, choose Greek yogurt, change 100 g to 200 g and save.
  At 200 g the portion provides 146 kcal, 20 g protein, 7.6 g carbs and 4 g fat.
  The daily total changes from 1,167 to 1,313 kcal, with 78.7 g protein,
  160.4 g carbs and 40.3 g fat after the addition.
- [Combined macros](../src/assets/select-foods.mp4) starts on the same day.
  Press and hold Overnight oats (250 g) and tap Oat latte (250 ml).
  Hold on the [selection subtotal](../src/assets/select-foods.webp) of 490 kcal,
  20 g protein, 66 g carbs and 16 g fat. The daily total stays at 1,167 kcal.
- [Group foods](../src/assets/group-foods.mp4) starts with those two foods selected.
  Tap Group, enter Breakfast and tap Group items. Expand the
  [Breakfast row](../src/assets/group-foods.webp) to show both foods and collapse
  it again. The same 490 kcal now appear on the group.

## Example conversations

The hero and first conversation share one saved food, chicken curry and rice,
with 140 kcal and 10 g protein per 100 g. The three portions weigh 420 g,
385 g and 405 g, giving 588, 539 and 567 kcal respectively. One chat request
can cover all three lunches. The chat app uses a separate `create_entries`
call for each date at 12:30.

The shake uses 250 ml of milk, 40 g of whey and 110 g of banana. The sample
library values add up to 400 kcal, 40 g protein, 42 g carbs and 8 g fat.
The day's totals move from 1,700 kcal, 90 g protein, 200 g carbs and 60 g fat
to the same 2,100 kcal and 130/242/68 g targets as the app clips.

The weight and calorie charts each cover eight weeks of sample logs. The
chat app can use `get_weighins` for the weights and `get_summary` for each
week's average intake on logged days. Week four has a 0.1 kg drop in average
weight and 120 fewer calories per logged day than week three.

The pizza example reserves 900 kcal for dinner. The oats and latte use the
same portions as the app recordings. They leave 710 kcal for lunch, split
between a 564 kcal wrap and 146 kcal of Greek yogurt.

The Orlino product example uses a fictional brand and nutrition values. It
assumes a chat app with web search to find the manufacturer's figures and
write access to save the food. At 65 kcal per 100 g, a 120 g portion adds
78 kcal.

## Food images

The images were generated with the built-in imagegen tool and encoded as
WebP at quality 84. Preserve the transparent background of the 1254 × 1254
hero cutout. The 800 × 800 sauce image shows the front label and loads
when the visitor selects **Look up food**.

### [Meal prep](../src/assets/meal-prep.webp)

> Premium food editorial cutout for a nutrition app hero, photorealistic,
> square composition on a transparent background. A beautiful compact
> cluster of EXACTLY THREE separate rectangular clear glass meal prep
> containers, all the same shape with rounded corners, each filled with the
> same homemade chicken tikka curry and fluffy basmati rice with pops of
> fresh green peas and delicate cilantro. A single OPEN full portion in
> front, angled diagonally from lower left to upper right, shows a gorgeous
> vivid orange-red saucy curry with large golden grilled chicken chunks and
> pearly white rice with green peas in separate halves. The entire open
> lunch is visible and closest to us. Behind it to the upper right, exactly
> two more matching glass lunch boxes stacked one on top of the other, both
> with neatly fitted translucent lids with thin sage green rims. The food
> in each is clearly visible through the glass and clear lid. Three
> generous, believable meal prep portions total, clear thick glass rims and
> natural reflections. Slightly overhead three-quarter camera view, soft
> directional daylight, warm inviting appetizing colors, subtle food
> imperfections, detailed fresh textures, casual home cooking styled for a
> beautiful modern cookbook. A tight, balanced, nearly square silhouette,
> fill the frame with the three boxes but keep every corner inside the
> frame. Isolate the complete cluster on transparency. No text, numbers,
> labels, stickers, props, utensils, hands, extra dishes, loose objects, or
> background surface.

### [Sauce bottle](../src/assets/tomato-basil.webp)

> A natural, photorealistic square smartphone snapshot of the FRONT of a
> single glass bottle of deep red tomato and basil pasta sauce, standing on
> a light oak kitchen worktop. Eye level with the front label, in focus. A
> short wide passata-style glass bottle with gently tapered shoulders and a
> small dark green screw cap, filled with textured red sauce. Its cream
> paper label has a bold dark-green fictional brand name “Orlino” and
> clearly legible words “Tomato & Basil” above a vintage drawing of two
> ripe red tomatoes with green basil leaves. Small “500 g” at the bottom of
> the label. No other words. Keep the typography beautifully simple and
> legible, with no nutritional information visible. Show the complete
> bottle including cap and base, centered, taking up about 73 percent of
> the image height. Casual warm daylight from a window, muted kitchen and
> pale sage backsplash softly blurred in the background, natural
> imperfections, realistic glass reflections. It should look like a photo
> someone would take at home to ask a chat assistant about this product. No
> hands, people, other bottles, overlaid text, frames, or watermarks.

## Type and marks

The local Latin variable font is [Geist](https://fonts.google.com/specimen/Geist)
under the [SIL Open Font License](../public/licenses/geist.txt). The OpenAI and Claude
marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons) under the
[MIT license](../public/licenses/lobe-icons.txt). The
[icon components](../src/components/Icon.tsx) include paths from
[Heroicons](https://heroicons.com) under the
[MIT license](../public/licenses/heroicons.txt). Vite bundles imported media
from `src/assets/` and copies these notices from `public/licenses/` into
`dist/licenses/`. It also generates `dependencies.txt` there from the
JavaScript packages included in the build.
