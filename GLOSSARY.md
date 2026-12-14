# Thuật Ngữ Dự Án: FDShowStudio

Tài liệu này quy định các thuật ngữ lập trình và thuật ngữ nghiệp vụ được sử dụng thống nhất trong codebase của dự án FDShowStudio, đặc biệt là các thành phần trên màn hình Editor (Timeline & Inspector).

## 1. Các Thành phần trên Timeline (Timeline Components)

### Playhead
- Định nghĩa: Đầu đọc phát nhạc/kịch bản thời gian thực.
- Hiển thị: Vạch dọc đứng màu đỏ (hoặc xanh lá khi đang phát) di chuyển trên timeline.
- Trong code: `this.playhead` (thuộc lớp `TimelineEditor`). Liên kết với `this.showDirector.elapsedTime` để lấy thời gian hiện tại của show.

### Anchor Head / Anchor Time
- Tên gọi khác: vạch xanh, vạch đỏ trên timeline
- Định nghĩa: Điểm neo thời gian (điểm chọn để chỉnh sửa/chèn hiệu ứng).
- Hiển thị: Vạch dọc đứng màu xanh dương (cyan) cố định trên timeline. Khi người dùng click vào ruler để chọn một thời điểm, điểm này sẽ thay đổi. Khi nhấn play, show sẽ bắt đầu phát từ vị trí này.
- Trong code: `this.anchorHead` (quản lý phần tử DOM hiển thị) và `this.anchorTime` (biến số thực lưu thời gian giây tương ứng).

### Ruler
- Định nghĩa: Thanh thước vạch thời gian (giây).
- Hiển thị: Phía trên cùng của timeline, chứa các vạch chia giây (ticks) và các con số thời gian.
- Trong code: `this.ruler` (thuộc lớp `TimelineEditor`).

### Tracks Area
- Định nghĩa: Vùng chứa các track (dòng) để đựng các khối sự kiện.
- Trong code: `this.tracksArea` (thuộc lớp `TimelineEditor`).

### Empty Space Context Menu (Menu chuột phải vùng trống)
- Định nghĩa: Menu ngữ cảnh hiển thị khi người dùng nhấn chuột phải vào vùng trống trên `Tracks Area` (không trúng bất kỳ block hay phần tử con nào của block).
- Hành vi: Tự động đưa `Anchor Head` và `Playhead` tới mốc thời gian tại vị trí chuột phải (qua `setAnchorTime(time, true)`), giữ nguyên các block đang được chọn (`selectedEvents`), và hiển thị các lệnh chèn/dán tại mốc mới (`Paste`, `Add Sequence`, `Add Drone/Shell JSON`).
- Trong code: Ngữ cảnh `targetType: 'empty_space'` (kiểm tra bằng `isEmptySpaceContext`) trong [src/ui/TimelineContextMenu.js](./src/ui/TimelineContextMenu.js) và sự kiện `contextmenu` trên `this.tracksArea` trong [src/ui/TimelineEditor.js](./src/ui/TimelineEditor.js).

### Block Context Menu (Menu chuột phải trên Block)
- Định nghĩa: Menu ngữ cảnh hiển thị khi người dùng nhấn chuột phải lên một block sự kiện đang được chọn trên `Tracks Area`.
- Hành vi: Giữ nguyên vị trí `Anchor Head` và `Playhead`, chỉ hiển thị các thao tác tác động lên block đang chọn (`Group`, `Ungroup`, `Distribute Spacing`, `Distribute Start Times`, `Export selected blocks`).
- Trong code: Ngữ cảnh `targetType: 'block'` (kiểm tra bằng `isBlockContext`) trong [src/ui/TimelineContextMenu.js](./src/ui/TimelineContextMenu.js) và sự kiện `contextmenu` trên từng phần tử `block` trong [src/ui/TimelineEditor.js](./src/ui/TimelineEditor.js).

### Time Stretch Multi-Selection (Kéo dãn khoảng cách cụm block)
- Định nghĩa: Thao tác kéo dãn hoặc thu hẹp tỷ lệ khoảng cách thời gian giữa các block đang được chọn trên Timeline, giữ nguyên điểm neo thời gian tại block đầu tiên.
- Thao tác chuột: Khi bôi đen từ 2 block trở lên, giữ phím `Alt` và kéo chuột tại mép phải (resize handle) của block ngoài cùng bên phải.
- Trong code: `this.isStretchingSelection`, `initSelectionStretch()`, `updateSelectionStretch()` trong [src/ui/TimelineEditor.js](./src/ui/TimelineEditor.js) và `stretchEvents()` trong [src/utils/timelineTransform.js](./src/utils/timelineTransform.js).

### Distribute Spacing (Chia đều khoảng hở)
- Định nghĩa: Giữ nguyên vị trí block đầu và block cuối, chia đều khoảng nghỉ (idle gap) giữa các block liền kề trong cụm được chọn (áp dụng khi chọn từ 3 block trở lên).
- Phím tắt / Menu: Nhấp chuột phải chọn `Distribute Spacing` hoặc nhấn tổ hợp `Alt + Shift + H`.
- Trong code: `distributeSpacing()` trong [src/utils/timelineTransform.js](./src/utils/timelineTransform.js) và `distributeSelectedSpacing()` trong [src/ui/TimelineEditor.js](./src/ui/TimelineEditor.js).

### Distribute Start Times (Chia đều mốc bắt đầu)
- Định nghĩa: Phân bố đều các mốc thời gian bắt đầu của các block được chọn với bước nhảy thời gian bằng nhau (áp dụng khi chọn từ 3 block trở lên).
- Phím tắt / Menu: Nhấp chuột phải chọn `Distribute Start Times` hoặc nhấn tổ hợp `Alt + Shift + T`.
- Trong code: `distributeStarts()` trong [src/utils/timelineTransform.js](./src/utils/timelineTransform.js) và `distributeSelectedStarts()` trong [src/ui/TimelineEditor.js](./src/ui/TimelineEditor.js).

---

## 2. Các Loại Khối trên Timeline (Timeline Sequences)

### Audio Sequence (Audio Block)
- Định nghĩa: Khối kịch bản âm thanh nhạc nền.
- Hiển thị: Hộp chữ nhật dài màu tím trên timeline.
- Trong code: Sự kiện có `type: 'audio'`. Được bổ sung thêm thuộc tính `beats: []` để lưu trữ các điểm nhịp và `_file` để lưu trữ đối tượng file âm thanh gốc.

### Drone Show Sequence (Drone Block)
- Định nghĩa: Khối biểu diễn dữ liệu bay của drone (được nhập từ file JSON).
- Hiển thị: Hộp chữ nhật màu xanh cyan.
- Trong code: Sự kiện có `type: 'droneshow'`.

### Effect Sequence (Event Block)
- Định nghĩa: Các khối sự kiện bắn pháo hoa đơn lẻ hoặc pháo chuỗi (comet, single, sequence, finale).
- Hiển thị: Các hộp chữ nhật có màu cam/hồng/xanh lam tùy thuộc vào loại hiệu ứng.
- Trong code: Sự kiện có các kiểu `type: 'sequence'`, `type: 'cometsequence'`, hoặc `type: 'finale'`.

---

## 3. Thuật ngữ về Nhấp Nhạc (Audio Beat Editing)

### Beat
- Định nghĩa: Điểm nhịp của bản nhạc.
- Hiển thị: Chấm vàng (yellow dot) nhỏ nằm ở giữa trên khối âm thanh (audio block).
- Trong code: Được lưu trữ trong mảng `beats` của thực thể `audio` (đơn vị tính bằng giây, tương đối so với thời điểm bắt đầu của file nhạc).

### Tap Beat
- Định nghĩa: Hành động gõ nhịp thủ công để đánh dấu nhịp nhạc theo thời gian thực.
- Phím tắt: Phím `B` (khi đang trong ngữ cảnh timeline).
- Trong code: Phóng sự kiện `timeline:tap-beat` hoặc gọi trực tiếp phương thức `this.tapBeat()`.

### Snap-to-beat
- Định nghĩa: Tính năng tự động hút (snap) khối hiệu ứng đang kéo thả vào đúng vị trí điểm nhịp (chấm vàng) gần nhất nếu nằm trong vùng lân cận (ngưỡng 0.15s).
- Trong code: Xử lý trong luồng kéo thả `onDrag` của `TimelineEditor.js`.

---

## 4. Giao diện Điều khiển & Hệ thống (Control & System UI)

### Property Inspector
- Định nghĩa: Bảng bên phải hiển thị thông tin thuộc tính chi tiết của sự kiện đang chọn và cho phép sửa các tham số (thời gian, âm lượng, preset, màu sắc).
- Trong code: Lớp `PropertyInspector` (khởi tạo trong `TimelineEditor`).

### Show Director
- Định nghĩa: Bộ điều phối phát và đồng bộ hóa âm thanh/hiệu ứng.
- Trong code: Lớp `ShowDirector`.

---

## 5. Giao diện Màn hình (Screens & Navigation)

### Màn hình Editor Show
- Định nghĩa: Màn hình trình diễn pháo hoa và âm nhạc chính tích hợp timeline (Fireworks Display / Timeline Editor).
- Phím tắt chuyển đổi: `Ctrl + 1` (hoặc `Cmd + 1` trên macOS).
- Trong code: Khởi chạy qua [src/main.js](../src/main.js) (thông qua [index.html](../index.html)).

### Màn hình Editor Animation
- Định nghĩa: Màn hình biên tập hoạt ảnh và chuyển động nâng cao của drone (Advanced Drone Editor - Animated).
- Phím tắt chuyển đổi: `Ctrl + 2` (hoặc `Cmd + 2` trên macOS).
- Trong code: Khởi chạy qua [src/editor/main.js](../src/editor/main.js) (thông qua [editor.html](../editor.html)).

### Màn hình Editor Formation / Editor Static
- Định nghĩa: Màn hình thiết kế đội hình tĩnh và bố cục sắp xếp drone (Static Formation Designer).
- Phím tắt chuyển đổi: `Ctrl + 3` (hoặc `Cmd + 3` trên macOS).
- Trong code: Khởi chạy qua [src/formation/main.js](./src/formation/main.js) (thông qua [formation.html](./formation.html)).

---

## 6. Thuật ngữ Hệ thống Pháo hoa (Firework System Terms)

### Shell
- Định nghĩa: Quả pháo hoa hoàn chỉnh bao gồm thân pháo, thuốc nổ, hạt màu và hiệu ứng được nạp vào kịch bản.
- Trong code: Lớp `ShellEntity` và các preset định nghĩa trong [src/factories/ShellPresetFactory.js](./src/factories/ShellPresetFactory.js).

### Lift / Launch
- Định nghĩa: Giai đoạn quả pháo được phóng từ mặt đất lên độ cao định trước trước khi phát nổ.
- Trong code: Thuộc tính `launchTrail`, âm thanh `lift` trong [src/systems/AudioSystem.js](./src/systems/AudioSystem.js).

### Burst
- Định nghĩa: Thời điểm và hành động quả pháo phát nổ bung tỏa các hạt màu trên bầu trời.
- Trong code: Phương thức `createBurst` và `updateBurstParticles` trong [src/systems/FireworkSystem.js](./src/systems/FireworkSystem.js).

### Shape (Hình học không gian ban đầu)
- Định nghĩa: Cấu trúc hình học phân bổ vị trí và hướng vận tốc của các hạt tại thời điểm bắt đầu nổ (t = 0).
- Các dạng tiêu biểu: Sphere (hình cầu), Ring (vành nhẫn), Heart (trái tim), Star (ngôi sao), Willow (vòm liễu), Double Helix (xoắn kép).
- Trong code: Xử lý chuyên trách bởi [src/factories/BurstShapeGenerator.js](./src/factories/BurstShapeGenerator.js).

### Triggered Effects (Hiệu ứng kích hoạt bật/tắt)
- Định nghĩa: Nhóm các hiệu ứng kích hoạt theo cơ chế bật/tắt trạng thái `true`/`false` (toggle modifiers), tác động trực tiếp tại thời điểm nổ (burst) hoặc thiết lập đặc tính vật lý/quang học cố định mà không sử dụng khoảng thời gian diễn tiến.
- Các thẻ tiêu biểu:
  - `burst-smoke`: Tạo khói nổ thể tích cuộn trào tức thời tại tâm nổ ngay khi quả pháo phát nổ.
  - `pistil`: Bật nhụy tâm (lõi pháo hoa) ở trung tâm quả pháo với hạt nhỏ và màu sắc tương phản.
  - `apex-hang`: Treo hạt tại đỉnh nổ nhằm giảm gia tốc rơi tự do trong thoáng chốc.
  - `slow-burst`: Giảm tốc độ bung hạt ban đầu để tạo hiệu ứng bung nở êm dịu, tao nhã.
  - `long-burn`: Kéo dài thời gian cháy của hạt pháo sau khi nổ.
- Trong code: Khai báo qua mảng `TOGGLE_MODIFIER_TAGS` trong `FireworkCompositionHelper.js`, hiển thị dưới dạng các nút bật/tắt `true`/`false` trong vùng `triggeredEffects` trên [src/ui/PropertyInspector.js](./src/ui/PropertyInspector.js).

### Active Effects (Hiệu ứng kích hoạt theo thời gian)
- Định nghĩa: Nhóm các hiệu ứng quang học và hành vi hạt được kích hoạt và diễn tiến theo cửa sổ thời gian (`startTime`/`endTime` hoặc `startRatio`/`endRatio`) trong vòng đời của hạt, có thể xếp chồng đồng thời (stackable) trên bất kỳ loại pháo hoặc comet nào.
- Các thẻ tiêu biểu:
  - `strobe`: Chớp nháy màu theo chu kỳ tần số cao trong khoảng thời gian chỉ định.
  - `white-strobe`: Chớp nháy ánh sáng trắng lấp lánh theo cửa sổ thời gian.
  - `glitter-strobe`: Chớp nháy kim tuyến siêu nhanh tạo độ lấp lánh dày đặc.
  - `sync_strobe`: Chớp nháy đồng bộ toàn bộ các hạt trong cùng một quả pháo/chùm pháo.
  - `crackle`: Nổ vi hạt lách tách thành chùm tia lửa cầu mini trong khoảng thời gian chỉ định.
  - `ghost`: Biến quang quét góc 3D từ bóng tối sang ánh sáng.
  - `ghost-flare`: Biến quang 3 giai đoạn gồm sáng ban đầu, ẩn tối ở giữa và tái bừng sáng chói lọi ở cuối.
  - `dark_phase`: Tạm tắt sáng toàn bộ hạt trong một khoảng thời gian rồi phát sáng trở lại.
  - `breathing_pulse`: Nhấp nhô độ sáng theo nhịp thở điều hòa theo thời gian.
  - `scintillation`: Lấp lánh kim cương ngẫu nhiên theo thời gian.
  - `no-trail`: Tắt vệt đuôi sáng trong khoảng thời gian chỉ định để giữ điểm hạt sắc nét.
  - `crossette`: Phân tách hạt pháo chính thành 4 tia vuông góc tại thời điểm chỉ định.
  - `tadpole-flurry`: Hạt nổ phóng chùm tia xù ngược chiều vận tốc tạo hình mũi tên nòng nọc trong khoảng thời gian bay.
  - `erratic-dart`: Hạt đổi hướng phóng ngoằn ngoèo đột ngột trên bầu trời.
  - `terminal_flare`: Bùng sáng rực rỡ ở giai đoạn cuối trước khi tắt.
  - `smoke_trail`: Sinh vệt khói theo quỹ đạo hạt trong khoảng thời gian chỉ định.
  - `cascade_wave`: Lan tỏa trình tự kích hoạt/tắt hạt theo pha thời gian.
- Trong code: Khai báo qua mảng `TIMED_EFFECT_TAGS` trong `FireworkCompositionHelper.js`, quản lý cửa sổ thời gian qua `effectWindows` trong `BurstParticleFactory.js` và chỉnh sửa trực quan trên [src/ui/ActiveEffectsTimeline.js](./src/ui/ActiveEffectsTimeline.js).

### Dynamics (Động lực học hạt sau nổ)
- Định nghĩa: Quy luật chuyển động, lực cản không khí, độ trôi, độ chùng và xoáy của hạt theo thời gian (t > 0).
- Các dạng tiêu biểu: Standard (tỏa đều), Willow (liễu rủ tàn), Flow (dòng chảy uốn lượn), Falling Leaves (lá rơi chao đảo), Falling Comets (sao chổi rơi).
- Trong code: Xử lý chuyên trách bởi [src/factories/BurstEffectProcessor.js](./src/factories/BurstEffectProcessor.js).

### Pistil (Nhụy tâm / Lõi pháo)
- Định nghĩa: Cấu trúc hạt tạo thành lõi nhụy ở trung tâm quả pháo với màu sắc tương phản hoặc thời gian cháy riêng.
- Trong code: Thuộc tính `pistil: true` và `pistilColor` trong cấu hình pháo.

### Crossette (Sao tách chữ thập)
- Trong code: Cờ `isCrossette`, tập chỉ số hạt `crossetteIndices`, thời gian `crossetteSplitTime` trong [src/systems/FireworkSystem.js](./src/systems/FireworkSystem.js).

### Crackle (Nổ vi hạt lách tách)
- Trong code: Cờ `crackle`, phương thức `spawnMicroCrackle` trong [src/systems/TrailSystem.js](./src/systems/TrailSystem.js) và sự kiện `firework:crackle`.

### Dying Ember (Hạt than tàn)
- Trong code: Thuộc tính `isDyingEmber` trong [src/systems/FireworkSystem.js](./src/systems/FireworkSystem.js).

### Comet (Sao chổi)
- Trong code: Hệ thống [src/systems/CometSystem.js](./src/systems/CometSystem.js) và các kiểu sự kiện `cometsequence`.

### Bouquet (Chùm pháo / Pháo cụm)
- Trong code: Phương thức `triggerBouquetBurst` trong [src/systems/FireworkSystem.js](./src/systems/FireworkSystem.js).

### Ghost / Ghost Flare (Pháo biến quang / Tàng hình)
- Trong code: Hiệu ứng `ghost`, `ghost-flare`, `ghost-kamuro` trong [src/factories/BurstEffectProcessor.js](./src/factories/BurstEffectProcessor.js).

### Strobe / Glitter (Nhấp nháy / Kim tuyến)
- Trong code: Hiệu ứng `strobe`, `white-strobe`, `glitter-strobe` trong [src/systems/FireworkSystem.js](./src/systems/FireworkSystem.js).

### Trail (Vệt sinh ra từ hạt chính)
- Định nghĩa: Chuỗi vi hạt phát sáng được giải phóng liên tục đằng sau quỹ đạo di chuyển của các hạt pháo chính (stars) hoặc rocket trong pha phóng, tạo thành vệt đuôi lấp lánh (sparkling trailing tail) và mờ dần theo thời gian.
- Đặc tính:
  - Có thể bật hoặc tắt linh hoạt thông qua thẻ hiệu ứng `no-trail` trên từng sự kiện pháo hoa.
  - Hỗ trợ kết hợp các hiệu ứng phụ trợ trên vệt như nhấp nháy (`strobe`), kim tuyến (`glitter`), hoặc nổ vi hạt lách tách (`crackle`).
- Trong code: Quản lý chuyên trách bởi lớp `TrailSystem` trong [src/systems/TrailSystem.js](./src/systems/TrailSystem.js), kết nối với luồng cập nhật hạt trong [src/systems/FireworkSystem.js](./src/systems/FireworkSystem.js) và [src/systems/CometSystem.js](./src/systems/CometSystem.js).

---

## 7. Thuật ngữ Mô phỏng Khói và Môi trường (Smoke & Environmental Simulation Terms)

### Quá trình gom hạt khói (Progressive Particle Coalescence)
- Định nghĩa: Cơ chế mô phỏng vật lý và quang học trong đó các cụm hạt khói nhỏ (hạt vệ tinh) mới sinh ra tự động hãm tốc, mờ dần sớm và sáp nhập thể tích vào hạt trung tâm (hạt nhân) để nở to thành một khối khói lớn đồng nhất, sau đó chuyển sinh thành màn sương mờ nền (ambient haze) trôi dạt êm dịu trên bầu trời.
- Cơ chế thành phần:
  - Hạt nhân (Nucleus Puff): Hạt trung tâm mang cờ `isNucleus: true`, nở phồng dần theo hàm `smoothstep` với hệ số `nucleusBoost` và chuyển sinh thành sương mờ nền khi đạt ngưỡng bàn giao (`handoverRatio ~ 30%`).
  - Hạt vệ tinh (Satellite Puff): Các hạt xung quanh mang cờ `isNucleus: false`, hãm tốc nhẹ về phía tâm và tiêu biến sớm ở mốc ~37.5% vòng đời để nhường thể tích cho hạt nhân.
  - Sương mờ nền (Ambient Haze): Trạng thái chuyển sinh mang cờ `isHaze: true`, duy trì thể tích lớn, độ mờ nhẹ và trôi dạt theo trường gió khí quyển với thời gian sống kéo dài (10s - 18s).
- Trong code: Triển khai trong [src/systems/SmokeSystem.js](./src/systems/SmokeSystem.js) (các thuộc tính `isNucleus`, `isHazePromoter`, `isHaze`, `nucleusBoost`) và cấu hình tại `FIREWORK_CONFIG.SMOKE` trong [src/config/fireworks.js](./src/config/fireworks.js).

### Hạt khói siêu to (Macro Smoke Cloud / Super-Cloud)
- Định nghĩa: Thực thể mây khói Tầng 3 có kích thước siêu lớn (`130 - 225m`), quản lý trạng thái trên CPU và render bằng Instanced Billboard Quad (`PlaneGeometry` 1 draw call duy nhất, miễn nhiễm giới hạn `gl_PointSize` của WebGL), đóng vai trò giữ không gian phủ khói liền mạch và bắt sáng thể tích theo từng pixel (`vWorldPos`) từ các loạt pháo hoa mới.
- Cơ chế vòng đời và hấp thụ:
  - Được thăng hạng từ các nhân khói Tầng 2 khi đạt ngưỡng gộp, hoặc tiếp nhận trực tiếp khói tràn ở giai đoạn Overflow Cascade (tốn 0 slot GPU) mà không làm mất 80% khói hiện có.
  - Khi đang hoạt động và chưa bão hòa (`isSaturated === false`), Hạt khói siêu to chủ động hấp thụ liên tục các hạt khói con trên không ở gần để tăng kích thước, độ đậm và tuổi thọ, đồng thời cho hạt con tan mượt về tâm bằng cơ chế Re-anchor Cross-Fade Dissolve (0% giật biến mất).
  - Bị khóa bão hòa (`isSaturated = true`) khi đạt ngưỡng số hạt hấp thụ tối đa (`maxAbsorbs`), vượt quá tỷ lệ vòng đời hấp thụ (`maxAbsorbLifeRatio`), hoặc chạm trần kích thước/độ đậm/tuổi thọ để trôi và tan tự nhiên theo gió.
  - Đồng bộ vật lý với trường gió (Quán tính theo kích thước): Hạt khói siêu to càng lớn thì quán tính càng lớn và trôi chậm hơn (`windFactorMax: 0.50` -> `windFactorMin: 0.32`), giúp khói con sinh sau nhẹ hơn (`~0.72x` gió) tự đuổi kịp từ phía đầu gió để hòa nhập tự nhiên theo đúng bài toán đuổi theo; khi gió mạnh thì giảm độ đậm trần, giảm gia hạn tuổi thọ và khuếch tán nhanh hơn.
- Trong code: Mảng `this.macroClouds`, lưới billboard `this.macroCanopyMesh`, các hàm `promoteToMacroCloud()`, `tryAbsorbChildIntoMacroCloud()`, `isMacroCloudSaturated()`, `updateMacroCanopy()` trong `SmokeSystem.js` và cấu hình `FIREWORK_CONFIG.SMOKE.macroCanopy` trong `../firework-engine/src/config/fireworks.js`.


