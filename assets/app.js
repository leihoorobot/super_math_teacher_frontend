const { createApp, computed, onMounted, reactive, ref } = Vue;

const API_BASE = localStorage.getItem("smt_api_base") || "http://127.0.0.1:8000/api";
const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const CURRICULUM_KEY = "smt_curriculum_tree_v1";

function loadLocalJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "") || fallback;
  } catch (_) {
    return fallback;
  }
}

function saveLocalJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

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
    const activeView = ref("teach");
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
    const selectedClassId = ref("");
    const selectedStudent = ref(null);
    const selectedTextbookId = ref("");
    const selectedChapterId = ref("");
    const curriculumTree = ref(loadLocalJson(CURRICULUM_KEY, []));
    const textbookForm = reactive({ title: "", grade: "七年级", subject: "数学" });
    const chapterForm = reactive({ title: "" });
    const prepareCourseForm = reactive({ courseId: "" });
    const pendingExport = reactive({ open: false, courseId: "", classId: "", title: "", summary: "", sortOrder: 1, htmlContent: "" });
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
    const selectedClass = computed(() =>
      classes.value.find(klass => String(klass.id) === String(selectedClassId.value))
    );
    const classGroups = computed(() => {
      const groups = {};
      classes.value.forEach(klass => {
        const grade = klass.grade || "未分级";
        if (!groups[grade]) groups[grade] = [];
        groups[grade].push(klass);
      });
      return groups;
    });
    const classStudents = computed(() => {
      const klass = selectedClass.value;
      if (!klass) return [];
      const count = Math.max(0, Number(klass.student_count || 0));
      return Array.from({ length: count }, (_, index) => ({
        id: `${klass.grade || "G"}-${String(index + 1).padStart(3, "0")}`,
        name: `学生 ${String(index + 1).padStart(2, "0")}`,
      }));
    });
    const selectedTextbook = computed(() =>
      curriculumTree.value.find(book => String(book.id) === String(selectedTextbookId.value))
    );
    const selectedChapter = computed(() =>
      selectedTextbook.value?.chapters?.find(chapter => String(chapter.id) === String(selectedChapterId.value))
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
      if (!selectedClassId.value && classes.value.length) {
        selectedClassId.value = String(classes.value[0].id);
      }
      if (!selectedTextbookId.value && curriculumTree.value.length) {
        selectedTextbookId.value = String(curriculumTree.value[0].id);
        selectedChapterId.value = String(curriculumTree.value[0].chapters?.[0]?.id || "");
      }
      if (!curriculumTree.value.length && courses.value.length) {
        curriculumTree.value = [
          {
            id: Date.now(),
            title: "数学默认教材",
            grade: "七年级",
            subject: "数学",
            chapters: [{ id: Date.now() + 1, title: "第一章", courseIds: courses.value.map(course => course.id) }],
          },
        ];
        selectedTextbookId.value = String(curriculumTree.value[0].id);
        selectedChapterId.value = String(curriculumTree.value[0].chapters[0].id);
        saveLocalJson(CURRICULUM_KEY, curriculumTree.value);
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
      const course = courseById(pendingExport.courseId);
      pendingExport.classId = selectedClassId.value || (course?.class_id ? String(course.class_id) : "");
      pendingExport.title = `第 ${visibleSections.value.length + 1} 个教材`;
      pendingExport.summary = "";
      pendingExport.sortOrder = visibleSections.value.length + 1;
      activeView.value = "prepare";
    }

    async function saveExportAsSection() {
      try {
        await api("/course-sections", {
          method: "POST",
          body: JSON.stringify({
            courseId: pendingExport.courseId,
            classId: pendingExport.classId,
            title: pendingExport.title,
            summary: pendingExport.summary,
            sortOrder: pendingExport.sortOrder,
            htmlContent: pendingExport.htmlContent,
          }),
        });
        pendingExport.open = false;
        selectedCourseId.value = String(pendingExport.courseId);
        selectedClassId.value = String(pendingExport.classId);
        notify("教材已上传，学生端可按班级查看");
        await refreshAll();
        const saved = courseSections.value
          .filter(section => String(section.course_id) === String(pendingExport.courseId))
          .sort((a, b) => b.id - a.id)[0];
        if (saved) await openSection(saved);
        activeView.value = "prepare";
      } catch (error) {
        notify(error.message);
      }
    }

    async function deleteCourseware(section) {
      if (!section || !confirm(`确定删除教材「${section.title}」吗？学生端将不再看到它。`)) return;
      try {
        await api(`/course-sections/${section.id}`, { method: "DELETE" });
        notify("教材已删除");
        if (selectedSection.value?.id === section.id) selectedSection.value = null;
        await refreshAll();
      } catch (error) {
        notify(error.message);
      }
    }

    function closeExportDialog() {
      pendingExport.open = false;
    }

    function courseById(courseId) {
      return courses.value.find(course => String(course.id) === String(courseId));
    }

    function sectionsForCourse(courseId) {
      return courseSections.value
        .filter(section => String(section.course_id) === String(courseId))
        .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));
    }

    function addTextbook() {
      if (!textbookForm.title.trim()) return notify("请填写教材名称");
      const book = {
        id: Date.now(),
        title: textbookForm.title.trim(),
        grade: textbookForm.grade,
        subject: textbookForm.subject,
        chapters: [],
      };
      curriculumTree.value.push(book);
      selectedTextbookId.value = String(book.id);
      textbookForm.title = "";
      saveLocalJson(CURRICULUM_KEY, curriculumTree.value);
      notify("教材已创建");
    }

    function addChapter() {
      if (!selectedTextbook.value) return notify("请先选择教材");
      if (!chapterForm.title.trim()) return notify("请填写章节名称");
      const chapter = { id: Date.now(), title: chapterForm.title.trim(), courseIds: [] };
      selectedTextbook.value.chapters.push(chapter);
      selectedChapterId.value = String(chapter.id);
      chapterForm.title = "";
      saveLocalJson(CURRICULUM_KEY, curriculumTree.value);
      notify("章节已插入");
    }

    function attachCourseToChapter() {
      if (!selectedChapter.value) return notify("请先选择章节");
      if (!prepareCourseForm.courseId) return notify("请选择课程");
      const exists = selectedChapter.value.courseIds.some(id => String(id) === String(prepareCourseForm.courseId));
      if (!exists) selectedChapter.value.courseIds.push(Number(prepareCourseForm.courseId));
      selectedCourseId.value = String(prepareCourseForm.courseId);
      prepareCourseForm.courseId = "";
      saveLocalJson(CURRICULUM_KEY, curriculumTree.value);
      notify("课程已插入章节");
    }

    function chooseCourse(courseId) {
      selectedCourseId.value = String(courseId);
      const course = courseById(courseId);
      if (course?.class_id) selectedClassId.value = String(course.class_id);
    }

    function chooseClass(klass) {
      selectedClassId.value = String(klass.id);
      selectedStudent.value = null;
    }

    function chooseStudent(student) {
      selectedStudent.value = student;
    }

    onMounted(async () => {
      window.addEventListener("message", event => {
        if ((event.data?.type === "SMT_TEXTBOOK_UPLOAD" || event.data?.type === "SMT_COURSEWARE_EXPORT") && event.data.html) {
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
      addChapter,
      addTeacher,
      addTextbook,
      attachCourseToChapter,
      authForm,
      chapterForm,
      chooseCourse,
      chooseClass,
      chooseStudent,
      classForm,
      classGroups,
      classStudents,
      classes,
      closeExportDialog,
      courseById,
      courseForm,
      courseSections,
      courses,
      curriculumTree,
      dashboard,
      deleteCourseware,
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
      prepareCourseForm,
      refreshAll,
      register,
      saveExportAsSection,
      sectionCount,
      sectionsForCourse,
      selectedChapter,
      selectedChapterId,
      selectedClass,
      selectedClassId,
      selectedCourse,
      selectedCourseId,
      selectedSection,
      selectedStudent,
      selectedTextbook,
      selectedTextbookId,
      teacherForm,
      teachers,
      textbookForm,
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

    <main v-else class="app-shell teacher-shell">
      <aside class="sidebar tree-sidebar">
        <div class="logo">SMT</div>
        <nav class="main-nav">
          <p class="explorer-title">教学工作台</p>
          <button :class="{active: activeView === 'teach'}" @click="activeView = 'teach'">
            <strong>课堂授课</strong>
            <span>查看已上传教材并投屏授课</span>
          </button>
          <button :class="{active: activeView === 'prepare'}" @click="activeView = 'prepare'; selectedSection = null">
            <strong>教材备课</strong>
            <span>整理教材、章节和课程关系</span>
          </button>
          <button :class="{active: activeView === 'courseware'}" @click="activeView = 'courseware'">
            <strong>上传教材</strong>
            <span>生成教材并发布到指定班级</span>
          </button>
          <button :class="{active: activeView === 'devices'}" @click="activeView = 'devices'">
            <strong>班级设备</strong>
            <span>查看班级学生端与设备状态</span>
          </button>
          <button v-if="isAdmin" :class="{active: activeView === 'classes'}" @click="activeView = 'classes'">
            <strong>班级管理</strong>
            <span>维护年级、班级和人数</span>
          </button>
          <button v-if="isAdmin" :class="{active: activeView === 'courses'}" @click="activeView = 'courses'">
            <strong>课程管理</strong>
            <span>绑定课程、教师和班级</span>
          </button>
          <button v-if="isAdmin" :class="{active: activeView === 'teachers'}" @click="activeView = 'teachers'">
            <strong>教师管理</strong>
            <span>管理教师账号与权限</span>
          </button>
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

        <section v-if="activeView === 'teach'" class="view single-workspace">
          <div class="section-block lesson-stage">
            <div class="preview-title">
              <div>
                <p class="eyebrow">当前上课</p>
                <h3>{{ selectedSection?.title || '请从左侧目录选择上课小节' }}</h3>
              </div>
              <button class="ghost" @click="activeView = 'prepare'">去备课</button>
            </div>
            <iframe v-if="selectedSection" class="section-preview-frame tall" :srcdoc="selectedSection.html_content" title="上课小节素材"></iframe>
            <div v-else class="empty-preview">从左侧课程树中选择一个小节素材。</div>
          </div>
        </section>

        <section v-if="activeView === 'prepare'" class="view prepare-workspace">
          <div class="section-block prepare-tools">
            <h3>新建教材</h3>
            <form class="form compact" @submit.prevent="addTextbook">
              <label>教材名称<input v-model="textbookForm.title" placeholder="例如：七年级上册数学" /></label>
              <label>年级<input v-model="textbookForm.grade" /></label>
              <label>科目<input v-model="textbookForm.subject" /></label>
              <button class="primary">新建教材</button>
            </form>

            <h3>插入章节</h3>
            <form class="form compact" @submit.prevent="addChapter">
              <label>选择教材
                <select v-model="selectedTextbookId">
                  <option value="">请选择教材</option>
                  <option v-for="book in curriculumTree" :value="book.id">{{ book.title }}</option>
                </select>
              </label>
              <label>章节名称<input v-model="chapterForm.title" placeholder="例如：第一章 有理数" /></label>
              <button class="primary">插入章节</button>
            </form>

            <h3>插入课程</h3>
            <form class="form compact" @submit.prevent="attachCourseToChapter">
              <label>选择章节
                <select v-model="selectedChapterId">
                  <option value="">请选择章节</option>
                  <option v-for="chapter in selectedTextbook?.chapters || []" :value="chapter.id">{{ chapter.title }}</option>
                </select>
              </label>
              <label>选择课程
                <select v-model="prepareCourseForm.courseId">
                  <option value="">请选择课程</option>
                  <option v-for="course in courses" :value="course.id">{{ course.name }}</option>
                </select>
              </label>
              <button class="primary">插入课程</button>
            </form>
          </div>

          <div class="section-block lesson-stage">
            <div class="preview-title">
              <div>
                <p class="eyebrow">小节 HTML</p>
                <h3>{{ selectedSection?.title || '选择小节或整理教材' }}</h3>
              </div>
              <button v-if="selectedSection" class="ghost" @click="selectedSection = null">整理新教材</button>
              <a v-else class="open-link" href="./courseware-organizer.html" target="_blank" rel="noreferrer">新窗口整理</a>
            </div>
            <iframe v-if="selectedSection" class="section-preview-frame tall" :srcdoc="selectedSection.html_content" title="备课教材"></iframe>
            <iframe v-else class="courseware-frame compact-frame" src="./courseware-organizer.html" title="教材整理"></iframe>
          </div>
        </section>

        <section v-if="activeView === 'devices'" class="view single-workspace">
          <div class="section-block device-panel">
            <div class="preview-title">
              <div>
                <p class="eyebrow">当前课程</p>
                <h3>{{ selectedStudent ? selectedStudent.id : (selectedClass?.name || selectedCourse?.name || '未选择课程') }}</h3>
              </div>
              <select v-model="selectedCourseId" @change="chooseCourse(selectedCourseId)">
                <option v-for="course in courses" :value="course.id">{{ course.name }}</option>
              </select>
            </div>
            <div class="student-grid">
              <article v-for="student in classStudents" :key="student.id">
                <strong>{{ student.id }}</strong>
                <span>{{ student.name }}</span>
              </article>
            </div>
            <div v-if="!classStudents.length" class="empty-preview">请选择班级查看学生学号。</div>
          </div>
        </section>

        <section v-if="false" class="view">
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
              <article
                v-for="section in visibleSections"
                :key="section.id"
                class="section-row"
                :class="{active: selectedSection?.id === section.id}"
              >
                <button @click="openSection(section)">
                  <span>第 {{ section.sort_order }} 节 · {{ section.class_name || '未指定班级' }}</span>
                  <strong>{{ section.title }}</strong>
                </button>
                <button class="danger-text" @click.stop="deleteCourseware(section)">删除</button>
              </article>
              <p v-if="selectedCourse && !visibleSections.length" class="empty-text">这个课程还没有教材，去「教材整理」生成后上传到班级即可。</p>
            </div>
          </div>
          <div class="section-block section-preview-panel">
            <div class="preview-title">
              <div>
                <p class="eyebrow">{{ selectedCourse?.name || '课程小节' }}</p>
                <h3>{{ selectedSection?.title || '选择一个小节查看 HTML' }}</h3>
              </div>
              <button class="ghost" @click="activeView = 'courseware'">去整理教材</button>
            </div>
            <iframe v-if="selectedSection" class="section-preview-frame" :srcdoc="selectedSection.html_content" title="小节 HTML 预览"></iframe>
            <div v-else class="empty-preview">点击左侧教材后在这里预览内容。</div>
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
              <h3>教材整理</h3>
            </div>
            <a class="open-link" href="./courseware-organizer.html" target="_blank" rel="noreferrer">新窗口打开</a>
          </div>
          <iframe class="courseware-frame" src="./courseware-organizer.html" title="教材整理"></iframe>
        </section>
      </section>
      <div v-if="pendingExport.open" class="modal-mask">
        <form class="export-dialog form" @submit.prevent="saveExportAsSection">
          <div class="dialog-head">
            <h3>上传教材到班级</h3>
            <button type="button" class="ghost" @click="closeExportDialog">关闭</button>
          </div>
          <label>选择课程
            <select v-model="pendingExport.courseId" required>
              <option value="">请选择课程</option>
              <option v-for="course in courses" :value="course.id">{{ course.name }}</option>
            </select>
          </label>
          <label>指定班级
            <select v-model="pendingExport.classId" required>
              <option value="">请选择班级</option>
              <option v-for="klass in classes" :value="klass.id">{{ klass.grade }} · {{ klass.name }}</option>
            </select>
          </label>
          <label>教材名称<input v-model="pendingExport.title" required /></label>
          <label>排序<input v-model.number="pendingExport.sortOrder" type="number" min="1" required /></label>
          <label>摘要<input v-model="pendingExport.summary" /></label>
          <button class="primary">上传教材</button>
        </form>
      </div>
      <div v-if="message" class="toast">{{ message }}</div>
    </main>
  `,
}).mount("#app");
