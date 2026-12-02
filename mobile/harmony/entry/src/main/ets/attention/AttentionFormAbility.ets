import { Want } from '@kit.AbilityKit'
import { FormExtensionAbility, formBindingData, formInfo } from '@kit.FormKit'
import {
  readAttentionWidget, recordAttentionWidget, refreshAttentionWidget, removeAttentionWidget
} from './AttentionWidgetStore'
import { attentionBinding } from './AttentionSnapshot'

export default class AttentionFormAbility extends FormExtensionAbility {
  onAddForm(want: Want): formBindingData.FormBindingData {
    const id = want.parameters?.[formInfo.FormParam.IDENTITY_KEY]
    const dimension = want.parameters?.[formInfo.FormParam.DIMENSION_KEY]
    const temporary = want.parameters?.[formInfo.FormParam.TEMPORARY_KEY] === true
    const filesDir = this.context.filesDir
    if (!temporary && typeof id === 'string') {
      recordAttentionWidget(filesDir, id)
    }
    const binding = attentionBinding(temporary ? '' : readAttentionWidget(filesDir))
    binding.wide = dimension === formInfo.FormDimension.Dimension_2_4 ? '1' : '0'
    return formBindingData.createFormBindingData(JSON.stringify(binding))
  }

  onCastToNormalForm(id: string): void {
    this.onUpdateForm(id)
  }

  onUpdateForm(id: string): void {
    const filesDir = this.context.filesDir
    recordAttentionWidget(filesDir, id)
    void refreshAttentionWidget(filesDir, id, readAttentionWidget(filesDir))
  }

  onRemoveForm(id: string): void {
    removeAttentionWidget(this.context.filesDir, id)
  }
}
