require("dotenv").config();
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL; // point to the test database!
const prisma = require("../db/prisma");
const httpMocks = require("node-mocks-http");
const EventEmitter = require("events").EventEmitter;
const waitForRouteHandlerCompletion = require("./waitForRouteHandlerCompletion.js");

const {
  index,
  show,
  create,
  update,
  deleteTask,
} = require("../controllers/taskController");

// a few useful globals
let user1 = null;
let user2 = null;
let saveRes = null;
let saveData = null;
let saveTaskId = null;

beforeAll(async () => {
  // clear database
  await prisma.task.deleteMany(); // delete all tasks
  await prisma.user.deleteMany(); // delete all users
  user1 = await prisma.user.create({data: { name: "Bob",
    email: "bob@sample.com", hashedPassword: "nonsense"}});
  user2 = await prisma.user.create({data: { name: "Alice",
    email: "alice@sample.com", hashedPassword: "nonsense"}});
});


describe("testing task creation", () => {
    it("14. cant create a task without a user id", async () => {
        const req = httpMocks.createRequest({
        method: "POST",
        body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        expect.assertions(1);
        try {
            await waitForRouteHandlerCompletion(create,req, saveRes);
        } catch (e) {
            expect(e.name).toBe("TypeError");
            }
    });
    it("15. You can't create a task with a bogus user id.", async () => {
        const req = httpMocks.createRequest({
        method: "POST",
        body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        req.user = { id: "sampleTextForID" }
        expect.assertions(1);
        try {
            await waitForRouteHandlerCompletion(create,req, saveRes);
        } catch (e) {
            expect(e.name).toBe("PrismaClientKnownRequestError");
        }
    });
    it("16. ", async () =>  {
        const req = httpMocks.createRequest({
        method: "POST",
        body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        req.user = { id: user1.id };
            
        await waitForRouteHandlerCompletion(create, req, saveRes);
        expect(saveRes.statusCode).toBe(201);
    })
    it("17. ", async () => {
        const req = httpMocks.createRequest({
        method: "POST",
        body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        req.user = { id: user1.id }

        await waitForRouteHandlerCompletion(create, req, saveRes);
        saveData = saveRes._getJSONData();

        expect(saveData.title).toBe("first task");
    })
    it("18. ", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        req.user = { id: user1.id }

        await waitForRouteHandlerCompletion(create, req, saveRes);
        saveData = saveRes._getJSONData();

        expect(saveData.isCompleted).toBe(false);
    })
    it("19. ", async () => {
        const req = httpMocks.createRequest({
            method: "POST",
            body: { title: "first task" },
        });
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        req.user = { id: user1.id }

        await waitForRouteHandlerCompletion(create, req, saveRes);
        saveData = saveRes._getJSONData();
        saveTaskId = saveData.id;
        expect(saveData).not.toHaveProperty("userId");
    })
})
    
describe("test getting created tasks", () => {
    it("20. You can't get a list of tasks without a user id", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
            body: {title: "first task"},
        });
        
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});   
        expect.assertions(1);
        
        try {
            await waitForRouteHandlerCompletion(index, req, saveRes);
        }
        catch (e) {
            expect(e.name).toBe("TypeError");
        }
    })
    it("21. If you user1's id on index() the call returns a 200 status.", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
        });
        req.user = {id: user1.id };
        saveRes = httpMocks.createResponse({eventEmitter: EventEmitter});
        await waitForRouteHandlerCompletion(index, req, saveRes);
        expect(saveRes.statusCode).toBe(200);
    })
    it("22. The returned object has a tasks array of length 1.", async () => {
        saveData = saveRes._getJSONData();
        expect(saveData.tasks.length).toBe(1);
    });
        it("23. The title in the first array object is as expected.", async () => {
        saveData = saveRes._getJSONData();
        expect(saveData.tasks[0].title).toBe("first task");
    });
        it("24. The first array object does not contain a userId.", async () => {
            saveData = saveRes._getJSONData();
            expect(saveData.tasks[0]).not.toHaveProperty("userId");
    });
        it("25. If you get the list of tasks using the userId from user2, you'll get a 404.", async () => {
            const req = httpMocks.createRequest({
                method: "GET",
                user: user2,
            });
            const res = httpMocks.createResponse({ eventEmitter: EventEmitter });

            await waitForRouteHandlerCompletion(index, req, res);

            expect(res.statusCode).toBe(404);
        });
    it("26. You can retrieve the created task using show().", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
            user: user1,
            params: { id: saveTaskId.toString() },
        });
        const res = httpMocks.createResponse({ eventEmitter: EventEmitter });

        await waitForRouteHandlerCompletion(show, req, res);
        saveData = res._getJSONData();

        expect({ status: res.statusCode, id: saveData.id }).toEqual({
            status: 200,
            id: saveTaskId,
        });
    });

    it("27. User2 cannot retrieve user1's task.", async () => {
        const req = httpMocks.createRequest({
            method: "GET",
            user: user2,
            params: { id: saveTaskId.toString() },
        });
        const res = httpMocks.createResponse({ eventEmitter: EventEmitter });

        await waitForRouteHandlerCompletion(show, req, res);

        expect(res.statusCode).toBe(404);
        });
     })
     
describe("update/delete tasks", async () => {
    it("28. User1 can set the task corresponding to saveTaskId to isCompleted: true", async () => {
        const req = httpMocks.createRequest({
            method: "PUT",
            user: user1,
            params: { id: saveTaskId.toString() },
            body: { isCompleted: true, },
        });
        const res = httpMocks.createResponse({eventEmitter: EventEmitter});

        await waitForRouteHandlerCompletion(update, req, res);

        const task = await prisma.task.findUnique({where: {id: saveTaskId}});
        expect(task.isCompleted).toBe(true);
    })
    it("29. User2 can't update this task", async () => {
        const req = httpMocks.createRequest({
            method: "PUT",
            user: user2,
            params: { id: saveTaskId.toString() },
            body: { isCompleted: false },
        });
            const res = httpMocks.createResponse({eventEmitter: EventEmitter});

            await waitForRouteHandlerCompletion(update, req, res);

            expect({
                status: res.statusCode,
                isCompleted: (
                await prisma.task.findUnique({ where: { id: saveTaskId } })
                )?.isCompleted,
            }).toEqual({ status: 404, isCompleted: true });
            });
        })
    it("30. User2 can't delete this task.", async () => {
        const req = httpMocks.createRequest({
            method: "DELETE",
            user: user2,
            params: {id: saveTaskId.toString() },
        });
            const res = httpMocks.createResponse({eventEmitter: EventEmitter});

            await waitForRouteHandlerCompletion(deleteTask, req, res);
            
            expect({
            status: res.statusCode,
            taskStillExists:
                (await prisma.task.findUnique({ where: { id: saveTaskId } })) !== null,
            }).toEqual({ status: 404, taskStillExists: true });

        })
        it("31. User1 can delete this task.", async () => {
            const req = httpMocks.createRequest({
                method: "DELETE",
                user: user1,
                params: { id: saveTaskId.toString() },
            });
            const res = httpMocks.createResponse({ eventEmitter: EventEmitter });

            await waitForRouteHandlerCompletion(deleteTask, req, res);

            expect({
            status: res.statusCode,
            taskStillExists:
                (await prisma.task.findUnique({ where: { id: saveTaskId } })) !== null,
            }).toEqual({ status: 200, taskStillExists: false });
        });
        it("32. Retrieving user1's tasks now returns a 404.", async () => {
            const req = httpMocks.createRequest({
            method: "GET",
            user: user1,
            params: { id: saveTaskId.toString() },
        });
        const res = httpMocks.createResponse({ eventEmitter: EventEmitter });

        await waitForRouteHandlerCompletion(show, req, res);

        expect(res.statusCode).toBe(404);
        });
     });

afterAll(async () => {
  await prisma.$disconnect();
});
