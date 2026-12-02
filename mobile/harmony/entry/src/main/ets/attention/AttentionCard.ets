import { ATTENTION_HOME_TARGET, attentionTimeIsFresh } from './AttentionSnapshot'

const storage = new LocalStorage()

@Entry(storage)
@Component
struct AttentionCard {
  @LocalStorageProp('wide') wide: string = '0'
  @LocalStorageProp('status') status: string = 'unknown'
  @LocalStorageProp('syncedAt') syncedAt: string = ''
  @LocalStorageProp('needsAttention') needsAttention: string = ''
  @LocalStorageProp('running') running: string = ''
  @LocalStorageProp('firstTarget') firstTarget: string = ''
  @LocalStorageProp('firstTitle') firstTitle: string = ''
  @LocalStorageProp('firstWorkspace') firstWorkspace: string = ''
  @LocalStorageProp('secondTarget') secondTarget: string = ''
  @LocalStorageProp('secondTitle') secondTitle: string = ''
  @LocalStorageProp('secondWorkspace') secondWorkspace: string = ''
  @State now: number = Date.now()

  private isFresh(now: number): boolean {
    return this.status === 'synced' && attentionTimeIsFresh(Number(this.syncedAt), Math.max(now, Date.now()))
  }

  private open(target: string): void {
    postCardAction(this, {
      action: 'router',
      abilityName: 'EntryAbility',
      params: { orcaAttention: target }
    })
  }

  private lastSyncTime(): string {
    const at = new Date(Number(this.syncedAt))
    return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  }

  @Builder
  private Heading() {
    Text($r('app.string.attention_widget_title'))
      .fontColor($r('app.color.orca_card_foreground'))
      .fontSize(14)
      .fontWeight(FontWeight.Medium)
      .maxLines(1)
      .textOverflow({ overflow: TextOverflow.Ellipsis })
  }

  @Builder
  private Summary() {
    if (this.isFresh(this.now)) {
      Text(this.needsAttention)
        .fontSize(30)
        .fontWeight(FontWeight.Bold)
        .fontColor($r('app.color.orca_card_foreground'))
        .maxLines(1)
      Text($r('app.string.attention_widget_running', this.running))
        .fontSize(12)
        .fontColor($r('app.color.orca_muted_foreground'))
        .maxLines(1)
      Text($r('app.string.attention_widget_synced', this.lastSyncTime()))
        .fontSize(11)
        .fontColor($r('app.color.orca_muted_foreground'))
        .maxLines(1)
    } else {
      Text(this.status === 'unpaired' ? $r('app.string.attention_widget_unpaired') : $r('app.string.attention_widget_unknown'))
        .fontSize(14)
        .fontColor($r('app.color.orca_muted_foreground'))
        .maxLines(2)
    }
  }

  @Builder
  private Session(index: number) {
    Row({ space: 8 }) {
      Text((index === 1 ? this.firstTitle : this.secondTitle) || $r('app.string.attention_widget_row', index))
        .fontSize(14)
        .fontColor($r('app.color.orca_card_foreground'))
        .maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
        .layoutWeight(1)
      if (index === 1 ? this.firstWorkspace : this.secondWorkspace) {
        Text(index === 1 ? this.firstWorkspace : this.secondWorkspace)
          .fontSize(12)
          .fontColor($r('app.color.orca_muted_foreground'))
          .constraintSize({ maxWidth: '42%' })
          .maxLines(1)
          .textOverflow({ overflow: TextOverflow.Ellipsis })
      }
    }
    .height('100%')
    .layoutWeight(1)
    .width('100%')
    .border({ width: { top: 1 }, color: $r('app.color.orca_border') })
    .accessibilityGroup(true)
    .onClick(() => {
      const target = index === 1 ? this.firstTarget : this.secondTarget
      this.open(this.isFresh(Date.now()) && target ? target : ATTENTION_HOME_TARGET)
    })
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // Form Kit permits minute ticks when visible. Keep the clock laid out so it can expire cached data.
      TextClock()
        .format('HH:mm')
        .width(1)
        .height(1)
        .opacity(0)
        .accessibilityLevel('no')
        .onDateChange(() => { this.now = Date.now() })
      if (this.wide === '1') {
        Column() {
          Row({ space: 8 }) {
            this.Heading()
            Blank()
            Text($r('app.string.attention_widget_all'))
              .fontSize(12)
              .fontColor($r('app.color.orca_card_foreground'))
              .height('100%')
              .onClick(() => this.open(ATTENTION_HOME_TARGET))
          }
          .width('100%')
          .height(32)
          .onClick(() => this.open(ATTENTION_HOME_TARGET))
          if (this.isFresh(this.now) && this.firstTarget) {
            this.Session(1)
            if (this.secondTarget) {
              this.Session(2)
            }
            Text($r('app.string.attention_widget_synced', this.lastSyncTime()))
              .fontSize(11)
              .fontColor($r('app.color.orca_muted_foreground'))
              .margin({ top: 4 })
          } else {
            Column({ space: 3 }) {
              this.Summary()
            }
            .alignItems(HorizontalAlign.Start)
            .justifyContent(FlexAlign.Center)
            .layoutWeight(1)
            .width('100%')
            .onClick(() => this.open(ATTENTION_HOME_TARGET))
          }
        }
        .width('100%')
        .height('100%')
        .padding({ top: 8, bottom: 12, left: 16, right: 16 })
        .alignItems(HorizontalAlign.Start)
      } else {
        Column() {
          this.Heading()
          Column({ space: 4 }) {
            this.Summary()
          }
          .alignItems(HorizontalAlign.Start)
          .justifyContent(FlexAlign.Center)
          .layoutWeight(1)
        }
        .width('100%')
        .height('100%')
        .padding(16)
        .alignItems(HorizontalAlign.Start)
        .accessibilityGroup(true)
        .onClick(() => this.open(ATTENTION_HOME_TARGET))
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.orca_card'))
  }
}
