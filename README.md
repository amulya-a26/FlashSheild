# FlashSheild
## 1. Project Overview

FlashSheild is an E-Commerce Flash Sale Protection System designed to control excessive API requests during high-traffic events such as online flash sales.

During flash sales, a large number of users may access an e-commerce application simultaneously. This can overload the server and affect application performance.

FlashSheild uses rate-limiting algorithms to manage incoming API requests, prevent excessive traffic, and ensure fair access to system resources.

## 2. Problem Statement

During e-commerce flash sales, multiple users send requests to the server simultaneously to purchase products or access services.

This sudden increase in traffic can cause:
- Server overload.
- Slow response times.
- Excessive API requests.
- Reduced application availability.
- Unfair access to resources.

FlashSheild addresses these problems by implementing rate-limiting algorithms that control the number of requests a client can make within a specified time period.

## 3. Objectives

- Control excessive API requests during flash sales.
- Protect backend services from request overload.
- Implement and compare different rate-limiting algorithms.
- Monitor allowed and blocked requests.
- Provide an interactive request simulation environment.
- Analyze algorithm performance through benchmarking.

## 4. Algorithms Implemented

### 4.1 Fixed Window Algorithm

The Fixed Window algorithm divides time into fixed intervals. It allows a predefined number of requests during each interval. Once the limit is reached, additional requests are blocked until the next window begins.

### 4.2 Sliding Window Algorithm

The Sliding Window algorithm maintains a continuously moving time window. It tracks requests within the recent time interval and allows or blocks new requests based on the configured limit.

### 4.3 Token Bucket Algorithm

The Token Bucket algorithm uses a virtual bucket containing tokens. Each incoming request consumes one token. Tokens are added back at a predefined refill rate. Requests are allowed when tokens are available and blocked when the bucket is empty.

## 5. Key Features

- **Admin Dashboard:** Displays request statistics and system activity.
- **Request Simulator:** Allows users to generate API requests and observe their results.
- **Algorithm Selection:** Supports Fixed Window, Sliding Window and Token Bucket.
- **Request Monitoring:** Tracks allowed and blocked requests.
- **Algorithm Configuration:** Allows configuration of request limits and time intervals.
- **Purchase Management:** Simulates product purchases and stock updates.
- **Benchmarking:** Compares the performance of the implemented algorithms.
- **Request Logs:** Maintains request activity information.

## 6. Technology Stack

### Frontend
- React.js
- Vite
- JavaScript
- CSS

### Backend
- Node.js
- JavaScript

### Testing and Benchmarking
- Node.js Test Runner
- Custom Benchmarking Script

### Deployment and Version Control
- Render
- Git
- GitHub

## 7. System Architecture

FlashSheild follows a frontend-backend architecture.

1. The frontend provides the user interface and request simulator.
2. The frontend communicates with the backend through API endpoints.
3. The backend processes incoming requests using the selected rate-limiting algorithm.
4. The algorithm determines whether a request should be allowed or blocked.
5. The backend sends the response to the frontend.
6. The dashboard displays request statistics and system activity.

## 8. Project Structure

```text
FlashSheild/
│
├── backend/
│   ├── src/
│   │   ├── algorithms/
│   │   │   ├── fixedWindow.js
│   │   │   ├── slidingWindow.js
│   │   │   └── tokenBucket.js
│   │   ├── routes.js
│   │   ├── server.js
│   │   └── state.js
│   │
│   ├── scripts/
│   │   ├── benchmark.js
│   │   └── boundaryDemo.js
│   │
│   ├── benchmarks/
│   ├── test/
│   └── package.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── styles/
│   │   ├── App.jsx
│   │   └── main.jsx
│   │
│   ├── package.json
│   └── vite.config.js
│
└── README.md
```

## 9. Installation and Execution

### Prerequisites

- Node.js version 18 or above.
- npm.
- Git.

### Step 1: Clone the Repository

```bash
git clone https://github.com/amulya-a26/FlashSheild.git
cd FlashSheild
```

### Step 2: Install Frontend Dependencies

```bash
npm install --prefix frontend
```

### Step 3: Build the Frontend

```bash
npm run build --prefix frontend
```

### Step 4: Install Backend Dependencies

```bash
npm install --prefix backend
```

### Step 5: Start the Backend

```bash
npm start --prefix backend
```

### Step 6: Open the Application

Open the following URL in your browser:

http://localhost:5000/

## 10. Testing

The project includes automated tests to verify the functionality of the rate-limiting algorithms and backend APIs.

Run the backend tests using:

```bash
npm test --prefix backend
```

## 11. Algorithm Benchmarking

FlashSheild includes a benchmarking module to compare the performance of the three rate-limiting algorithms.

The benchmarking process evaluates:
- Number of allowed requests.
- Number of blocked requests.
- Execution time.
- Throughput.
- Memory usage changes.

Run the benchmarking script using:

```bash
npm run benchmark --prefix backend
```

The generated benchmark results are stored in:

`backend/benchmarks/results/benchmark-results.json`

## 12. Live Deployment

The application is deployed using Render.

**Live Application:**

https://flashsheild-mzh0.onrender.com/

**Backend Health Check:**

https://flashsheild-mzh0.onrender.com/api/health

*Note: The free Render instance may take some time to respond after a period of inactivity.*

## 13. GitHub Repository

https://github.com/amulya-a26/FlashSheild

## 14. Team Members and Contributions

### Member 1: Audma Amulya
**Responsibilities:**
- Backend Development.
- Implementation of the Fixed Window Algorithm.

### Member 2: Macharla Karthik
**Responsibilities:**
- Frontend Development.
- Implementation of the Sliding Window Algorithm.

### Member 3: Shaik Sidra Thabassum
**Responsibilities:**
- Frontend and Backend Integration.
- Project Deployment.
- Implementation of the Token Bucket Algorithm.

---

## 15. Conclusion

FlashSheild provides a rate-limiting solution for managing excessive API requests during e-commerce flash sales.

By implementing Fixed Window, Sliding Window and Token Bucket algorithms, the system demonstrates different approaches to controlling request traffic.

The dashboard, request simulator and benchmarking module help visualize and compare algorithm behavior and performance.

The project demonstrates the practical application of API rate limiting in protecting backend services and managing high-traffic scenarios.