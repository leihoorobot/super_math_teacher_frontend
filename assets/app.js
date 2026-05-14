const { createApp, computed, onMounted, reactive, ref } = Vue;

const API_BASE = localStorage.getItem("smt_api_base") || "http://127.0.0.1:8000/api";
const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function emptyTeacher() {
  return {
    username: "",
    password: "Teacher123456",
    name: "",
    email: "",
    phone: "",
    employeeNo: "",
    subject: "数学",
    title: "教师",
    department: "数学教研组",
    hireDate: "",
    status: "ACTIVE",
    bio: "",
  };
}

createApp({
  setup() {
    const token = ref(localStorage.getItem("smt_token") || "");
    const user = ref(JSON.parse(localStorage.getItem("smt_user") || "null"));
    const activeView = ref("dashboard");
    const loading = ref(false);
    const message = ref("");
    const mode = ref("login");
    const authForm = reactive({
      username: "admin",
      password: "Admin123456",
      name: "",
      email: "",
      phone: "",
      subject: "数学",
    });
    const dashboard = reactive({ stats: {}, notices: [] });
    const teachers = ref([]);
    const classes = ref([]);
    const courses = ref([]);
    const courseSections = ref([]);
    const selectedCourseId = ref("");
    const selectedSection = ref(null);
    const pendingExport = reactive({ open: false, courseId: "", title: "", summary: "", sortOrder: 1, htmlContent: "" });
    const teacherForm = reactive(emptyTeacher());
    const classForm = reactive({ name: "", grade: "初一", studentCount: 40, headTeacherId: "" });
    const courseForm = reactive({
      name: "",
      subject: "数学",
      teacherId: "",
      classId: "",
      weekday: 1,
      lessonTime: "08:00-08:45",
      room: "",
    });

    const isAuthed = computed(() => Boolean(token.value && user.value));
    const isAdmin = computed(() => user.value?.role === "ADMIN");
    const visibleSections = computed(() =>
      courseSections.value.filter(section => String(section.course_id) === String(selectedCourseId.value))
    );
    const selectedCourse = computed(() =>
      courses.value.find(course => String(course.id) === String(selectedCourseId.value))
    );

    async function api(path, options = {}) {
      const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
      if (token.value) headers.Authorization = `Bearer ${token.value}`;
      const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "请求失败");
      return data;
    }

    function notify(text) {
      message.value = text;
      window.clearTimeout(notify.timer);
      notify.timer = window.setTimeout(() => (message.value = ""), 2600);
    }

    async function login() {
      loading.value = true;
      try {
        const data = await api("/auth/login", {
          method: "POST",
          body: JSON.stringify({ username: authForm.username, password: authForm.password }),
        });
        token.value = data.token;
        user.value = data.user;
        localStorage.setItem("smt_token", data.token);
        localStorage.setItem("smt_user", JSON.stringify(data.user));
        notify("登录成功");
        await refreshAll();
      } catch (error) {
        notify(error.message);
      } finally {
        loading.value = false;
      }
    }

    async function register() {
      loading.value = true;
      try {
        await api("/auth/register", {
          method: "POST",
          body: JSON.stringify(authForm),
        });
        notify("注册成功，请登录");
        mode.value = "login";
      } catch (error) {
        notify(error.message);
      } finally {
        loading.value = false;
      }
    }

    async function logout() {
      try {
        await api("/auth/logout", { method: "POST" });
      } catch (_) {
        // Local logout is still valid if the token has already expired.
      }
      token.value = "";
      user.value = null;
      localStorage.removeItem("smt_token");
      localStorage.removeItem("smt_user");
    }

    async function refreshAll() {
      if (!isAuthed.value) return;
      const [dash, teacherData, classData, courseData, sectionData] = await Promise.all([
        api("/dashboard"),
        api("/teachers"),
        api("/classes"),
        api("/courses"),
        api("/course-sections"),
      ]);
      dashboard.stats = dash.stats;
      dashboard.notices = dash.notices;
      teachers.value = teacherData.items;
      classes.value = classData.items;
      courses.value = courseData.items;
      courseSections.value = sectionData.items;
      if (!selectedCourseId.value && courses.value.length) {
        selectedCourseId.value = String(courses.value[0].id);
      }
    }

    async function addTeacher() {
      try {
        await api("/teachers", { method: "POST", body: JSON.stringify(teacherForm) });
        Object.assign(teacherForm, emptyTeacher());
        notify("教师已创建");
        await refreshAll();
      } catch (error) {
        notify(error.message);
      }
    }

    async function addClass() {
      try {
        await api("/classes", { method: "POST", body: JSON.stringify(classForm) });
        Object.assign(classForm, { name: "", grade: "初一", studentCount: 40, headTeacherId: "" });
        notify("班级已创建");
        await refreshAll();
      } catch (error) {
        notify(error.message);
      }
    }

    async function addCourse() {
      try {
        await api("/courses", { method: "POST", body: JSON.stringify(courseForm) });
        Object.assign(courseForm, {
          name: "",
          subject: "数学",
          teacherId: "",
          classId: "",
          weekday: 1,
          lessonTime: "08:00-08:45",
          room: "",
        });
        notify("课程已创建");
        await refreshAll();
      } catch (error) {
        notify(error.message);
      }
    }

    async function openSection(section) {
      try {
        const data = await api(`/course-sections/${section.id}`);
        selectedSection.value = data.item;
        selectedCourseId.value = String(data.item.course_id);
      } catch (error) {
        notify(error.message);
      }
    }

    function sectionCount(courseId) {
      return courseSections.value.filter(section => String(section.course_id) === String(courseId)).length;
    }

    function openExportSave(html) {
      pendingExport.open = true;
      pendingExport.htmlContent = html;
      pendingExport.courseId = selectedCourseId.value || (courses.value[0] ? String(courses.value[0].id) : "");
      pendingExport.title = `第 ${visibleSections.value.length + 1} 小节`;
      pendingExport.summary = "";
      pendingExport.sortOrder = visibleSections.value.length + 1;
      activeView.value = "courseware";
    }

    async function saveExportAsSection() {
      try {
        await api("/course-sections", {
          method: "POST",
          body: JSON.stringify({
            courseId: pendingExport.courseId,
            title: pendingExport.title,
            summary: pendingExport.summary,
            sortOrder: pendingExport.sortOrder,
            htmlContent: pendingExport.htmlContent,
          }),
        });
        pendingExport.open = false;
        selectedCourseId.value = String(pendingExport.courseId);
        notify("已保存为课程小节");
        await refreshAll();
        const saved = courseSections.value
          .filter(section => String(section.course_id) === String(pendingExport.courseId))
          .sort((a, b) => b.id - a.id)[0];
        if (saved) await openSection(saved);
        activeView.value = "courses";
      } catch (error) {
        notify(error.message);
      }
    }

    function closeExportDialog() {
      pendingExport.open = false;
    }

    onMounted(async () => {
      window.addEventListener("message", event => {
        if (event.data?.type === "SMT_COURSEWARE_EXPORT" && event.data.html) {
          openExportSave(event.data.html);
        }
      });
      if (isAuthed.value) {
        try {
          await refreshAll();
        } catch (_) {
          await logout();
        }
      }
    });

    return {
      API_BASE,
      WEEKDAYS,
      activeView,
      addClass,
      addCourse,
      addTeacher,
      authForm,
      classForm,
      classes,
      closeExportDialog,
      courseForm,
      courseSections,
      courses,
      dashboard,
      isAdmin,
      isAuthed,
      loading,
      login,
      logout,
      message,
      mode,
      notify,
      openSection,
      pendingExport,
      refreshAll,
      register,
      saveExportAsSection,
      sectionCount,
      selectedCourse,
      selectedCourseId,
      selectedSection,
      teacherForm,
      teachers,
      user,
      visibleSections,
    };
  },
  template: `
    <main v-if="!isAuthed" class="auth-shell">
      <section class="brand-panel">
        <p class="eyebrow">Super Math Teacher</p>
        <h1>教师管理系统</h1>
        <p>围绕教师档案、班级、课程和校园通知搭建的前后端分离基础项目。</p>
        <div class="auth-stats">
          <span>管理员</span>
          <span>教师</span>
          <span>班级</span>
          <span>课程</span>
        </div>
      </section>
      <section class="auth-card">
        <div class="tabs">
          <button :class="{active: mode === 'login'}" @click="mode = 'login'">登录</button>
          <button :class="{active: mode === 'register'}" @click="mode = 'register'">注册</button>
        </div>
        <form v-if="mode === 'login'" @submit.prevent="login" class="form">
          <label>用户名<input v-model="authForm.username" autocomplete="username" /></label>
          <label>密码<input v-model="authForm.password" type="password" autocomplete="current-password" /></label>
          <button class="primary" :disabled="loading">{{ loading ? '处理中...' : '登录系统' }}</button>
          <p class="hint">默认管理员：admin / Admin123456</p>
        </form>
        <form v-else @submit.prevent="register" class="form">
          <label>用户名<input v-model="authForm.username" autocomplete="username" /></label>
          <label>姓名<input v-model="authForm.name" /></label>
          <label>密码<input v-model="authForm.password" type="password" autocomplete="new-password" /></label>
          <label>邮箱<input v-model="authForm.email" type="email" /></label>
          <label>手机号<input v-model="authForm.phone" /></label>
          <label>任教学科<input v-model="authForm.subject" /></label>
          <button class="primary" :disabled="loading">{{ loading ? '处理中...' : '注册教师账号' }}</button>
        </form>
      </section>
    </main>

    <main v-else class="app-shell">
      <aside class="sidebar">
        <div class="logo">SMT</div>
        <nav>
          <button :class="{active: activeView === 'dashboard'}" @click="activeView = 'dashboard'">工作台</button>
          <button :class="{active: activeView === 'teachers'}" @click="activeView = 'teachers'">教师档案</button>
          <button :class="{active: activeView === 'classes'}" @click="activeView = 'classes'">班级管理</button>
          <button :class="{active: activeView === 'courses'}" @click="activeView = 'courses'">课程安排</button>
          <button :class="{active: activeView === 'courseware'}" @click="activeView = 'courseware'">课件整理</button>
        </nav>
      </aside>

      <section class="content">
        <header class="topbar">
          <div>
            <p class="eyebrow">当前账号</p>
            <h2>{{ user.name }} · {{ user.role === 'ADMIN' ? '管理员' : '教师' }}</h2>
          </div>
          <div class="top-actions">
            <button class="ghost" @click="refreshAll">刷新</button>
            <button class="ghost" @click="logout">退出</button>
          </div>
        </header>

        <section v-if="activeView === 'dashboard'" class="view">
          <div class="metric-grid">
            <article><strong>{{ dashboard.stats.teachers || 0 }}</strong><span>教师</span></article>
            <article><strong>{{ dashboard.stats.classes || 0 }}</strong><span>班级</span></article>
            <article><strong>{{ dashboard.stats.courses || 0 }}</strong><span>课程</span></article>
            <article><strong>{{ dashboard.stats.students || 0 }}</strong><span>学生</span></article>
          </div>
          <div class="section-block">
            <h3>近期通知</h3>
            <div class="notice-list">
              <article v-for="notice in dashboard.notices" :key="notice.id">
                <strong>{{ notice.title }}</strong>
                <p>{{ notice.content }}</p>
              </article>
            </div>
          </div>
        </section>

        <section v-if="activeView === 'teachers'" class="view grid-view">
          <div class="section-block table-block">
            <h3>教师档案</h3>
            <table>
              <thead><tr><th>姓名</th><th>账号</th><th>科目</th><th>职称</th><th>部门</th><th>状态</th></tr></thead>
              <tbody>
                <tr v-for="teacher in teachers" :key="teacher.id">
                  <td>{{ teacher.name }}</td>
                  <td>{{ teacher.username }}</td>
                  <td>{{ teacher.subject || '-' }}</td>
                  <td>{{ teacher.title || '-' }}</td>
                  <td>{{ teacher.department || '-' }}</td>
                  <td><span class="pill">{{ teacher.status === 'ACTIVE' ? '启用' : '停用' }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <form v-if="isAdmin" class="section-block form compact" @submit.prevent="addTeacher">
            <h3>新增教师</h3>
            <label>姓名<input v-model="teacherForm.name" /></label>
            <label>账号<input v-model="teacherForm.username" /></label>
            <label>初始密码<input v-model="teacherForm.password" type="password" /></label>
            <label>工号<input v-model="teacherForm.employeeNo" /></label>
            <label>科目<input v-model="teacherForm.subject" /></label>
            <label>职称<input v-model="teacherForm.title" /></label>
            <label>部门<input v-model="teacherForm.department" /></label>
            <button class="primary">保存教师</button>
          </form>
        </section>

        <section v-if="activeView === 'classes'" class="view grid-view">
          <div class="section-block table-block">
            <h3>班级列表</h3>
            <table>
              <thead><tr><th>班级</th><th>年级</th><th>班主任</th><th>人数</th><th>状态</th></tr></thead>
              <tbody>
                <tr v-for="klass in classes" :key="klass.id">
                  <td>{{ klass.name }}</td>
                  <td>{{ klass.grade }}</td>
                  <td>{{ klass.head_teacher_name || '-' }}</td>
                  <td>{{ klass.student_count }}</td>
                  <td><span class="pill">{{ klass.status }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <form v-if="isAdmin" class="section-block form compact" @submit.prevent="addClass">
            <h3>新增班级</h3>
            <label>班级名称<input v-model="classForm.name" /></label>
            <label>年级<input v-model="classForm.grade" /></label>
            <label>学生人数<input v-model.number="classForm.studentCount" type="number" min="0" /></label>
            <label>班主任
              <select v-model="classForm.headTeacherId">
                <option value="">未指定</option>
                <option v-for="teacher in teachers" :value="teacher.id">{{ teacher.name }}</option>
              </select>
            </label>
            <button class="primary">保存班级</button>
          </form>
        </section>

        <section v-if="activeView === 'courses'" class="view course-manager">
          <div class="section-block course-list-panel">
            <h3>课程与小节</h3>
            <div class="course-list">
              <article
                v-for="course in courses"
                :key="course.id"
                class="course-item"
                :class="{active: String(course.id) === String(selectedCourseId)}"
                @click="selectedCourseId = String(course.id)"
              >
                <div>
                  <strong>{{ course.name }}</strong>
                  <p>{{ course.class_name || '未指定班级' }} · {{ course.teacher_name || '未指定教师' }}</p>
                  <span>{{ WEEKDAYS[course.weekday - 1] }} {{ course.lesson_time }} · {{ course.room || '未指定教室' }}</span>
                </div>
                <b>{{ sectionCount(course.id) }} 节</b>
              </article>
            </div>
            <div class="section-list">
              <button
                v-for="section in visibleSections"
                :key="section.id"
                :class="{active: selectedSection?.id === section.id}"
                @click="openSection(section)"
              >
                <span>第 {{ section.sort_order }} 节</span>
                <strong>{{ section.title }}</strong>
              </button>
              <p v-if="selectedCourse && !visibleSections.length" class="empty-text">这个课程还没有小节，去「课件整理」导出后保存即可。</p>
            </div>
          </div>
          <div class="section-block section-preview-panel">
            <div class="preview-title">
              <div>
                <p class="eyebrow">{{ selectedCourse?.name || '课程小节' }}</p>
                <h3>{{ selectedSection?.title || '选择一个小节查看 HTML' }}</h3>
              </div>
              <button class="ghost" @click="activeView = 'courseware'">去整理课件</button>
            </div>
            <iframe v-if="selectedSection" class="section-preview-frame" :srcdoc="selectedSection.html_content" title="小节 HTML 预览"></iframe>
            <div v-else class="empty-preview">点击左侧小节后在这里预览导出的 HTML。</div>
          </div>
          <form v-if="isAdmin" class="section-block form compact" @submit.prevent="addCourse">
            <h3>新增课程</h3>
            <label>课程名称<input v-model="courseForm.name" /></label>
            <label>科目<input v-model="courseForm.subject" /></label>
            <label>教师
              <select v-model="courseForm.teacherId">
                <option value="">未指定</option>
                <option v-for="teacher in teachers" :value="teacher.id">{{ teacher.name }}</option>
              </select>
            </label>
            <label>班级
              <select v-model="courseForm.classId">
                <option value="">未指定</option>
                <option v-for="klass in classes" :value="klass.id">{{ klass.name }}</option>
              </select>
            </label>
            <label>星期
              <select v-model.number="courseForm.weekday">
                <option v-for="(day, idx) in WEEKDAYS" :value="idx + 1">{{ day }}</option>
              </select>
            </label>
            <label>节次<input v-model="courseForm.lessonTime" /></label>
            <label>教室<input v-model="courseForm.room" /></label>
            <button class="primary">保存课程</button>
          </form>
        </section>

        <section v-if="activeView === 'courseware'" class="view courseware-view">
          <div class="section-block courseware-header">
            <div>
              <p class="eyebrow">教学工具</p>
              <h3>课件整理</h3>
            </div>
            <a class="open-link" href="./courseware-organizer.html" target="_blank" rel="noreferrer">新窗口打开</a>
          </div>
          <iframe class="courseware-frame" src="./courseware-organizer.html" title="课件整理"></iframe>
        </section>
      </section>
      <div v-if="pendingExport.open" class="modal-mask">
        <form class="export-dialog form" @submit.prevent="saveExportAsSection">
          <div class="dialog-head">
            <h3>保存为课程小节</h3>
            <button type="button" class="ghost" @click="closeExportDialog">关闭</button>
          </div>
          <label>选择课程
            <select v-model="pendingExport.courseId" required>
              <option value="">请选择课程</option>
              <option v-for="course in courses" :value="course.id">{{ course.name }}</option>
            </select>
          </label>
          <label>小节名称<input v-model="pendingExport.title" required /></label>
          <label>排序<input v-model.number="pendingExport.sortOrder" type="number" min="1" required /></label>
          <label>摘要<input v-model="pendingExport.summary" /></label>
          <button class="primary">保存小节</button>
        </form>
      </div>
      <div v-if="message" class="toast">{{ message }}</div>
    </main>
  `,
}).mount("#app");
