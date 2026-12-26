// The static edition makes no API calls until the user chooses a transfer.
const OwnServer = {
  endpoint: '/api/public-backup',
  form() {
    return `<details class="card"><summary>其他方式 · Python 手动同步</summary>
      <form onsubmit="OwnServer.transfer(event)">
        <label class="habit-row">本站服务访问码<input style="min-width:0;width:55%" type="password" name="key" autocomplete="off" required></label>
        <button class="btn btn-outline btn-sm" name="direction" value="pull">读取服务端版本</button>
        <button class="btn btn-outline btn-sm" name="direction" value="push">保存到服务端</button>
        <p role="status"></p>
      </form></details>`;
  },
  async transfer(event) {
    event.preventDefault();
    if (PlanSync.connected()) {showToast('请先断开 Cloudflare 自动同步','warning');return;}
    const form = event.currentTarget;
    if (form.dataset.busy) return;
    form.dataset.busy = '1';
    const report = form.querySelector('[role="status"]');
    const headers = {Authorization:'Bearer '+form.elements.key.value.trim()};
    const push = event.submitter?.value === 'push';
    try {
      let options = {headers,cache:'no-store',redirect:'error'};
      if (push) {
        const revision = Number(localStorage.getItem('cp_public_server_revision') || 0);
        options = {...options, method:'POST', headers:{...headers,'Content-Type':'application/json'},
          body:JSON.stringify({revision,backup:PublicBackup.capture()})};
      }
      const reply = await fetch(this.endpoint,options);
      if (reply.status===404 || reply.status===501) throw Error('此站未启用自托管同步服务。');
      if (!reply.headers.get('content-type')?.includes('application/json')) throw Error('此站未提供公开版同步接口。');
      const result = await reply.json();
      if (!reply.ok) throw Error(result.error || '同步失败，请重试。');
      if (!push) {
        if (result.backup===null) {report.textContent='服务端还没有记录，可先保存本机计划。';return;}
        PublicBackup.validate(result.backup);
        if (!confirm('用服务端版本替换本机计划？当前版本会同时下载为 JSON。')) return;
        await PlanSync.beforeReplace();PublicBackup.restore(result.backup);
      }
      localStorage.setItem('cp_public_server_revision',String(result.revision));
      report.textContent = (push?'已保存':'已读取')+' · 版本 '+result.revision;
      if (!push) { switchTab('tasks');showToast('已读取服务端版本','success'); }
    } catch (error) {report.textContent=error.message;}
    finally {delete form.dataset.busy;}
  }
};
